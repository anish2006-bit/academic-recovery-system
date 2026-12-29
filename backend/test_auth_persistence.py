import os
import secrets
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from . import auth, db
from .main import app


class PersistenceTests(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.url = "sqlite:///" + (Path(folder.name) / "accounts.db").as_posix()
        self.client = TestClient(app, base_url="https://127.0.0.1")
        self.addCleanup(self.client.close)
        self.addCleanup(app.dependency_overrides.pop, db.session)
        self.restart()
        self.body = dict(username="Case_Test.", password=secrets.token_urlsafe(24))
        self.headers = {"X-Recovery-Restore": "1"}

    def restart(self):
        if hasattr(self, "factory"):
            self.factory.kw["bind"].dispose()
        self.factory = db.database(self.url)
        self.addCleanup(self.factory.kw["bind"].dispose)

        def session():
            with self.factory.begin() as s:
                yield s

        app.dependency_overrides[db.session] = session

    def restore(self):
        return self.client.post("/api/auth/restore", headers=self.headers)

    def test_database_and_login(self):
        with patch.dict(os.environ, {"DATABASE_URL": ""}):
            expected = Path(__file__).resolve().parents[1] / "recovery.sqlite3"
            self.assertEqual(db.database_url(), "sqlite:///" + expected.as_posix())
        with patch.dict(os.environ, {"DATABASE_URL": self.url}):
            self.assertEqual(db.database_url(), self.url)
        registered = self.client.post("/api/auth/register", json=self.body)
        self.assertEqual(registered.status_code, 200)
        self.assertNotIn(auth.COOKIE, self.client.cookies)
        self.restart()
        self.assertIsNone(self.restore().json())
        for changes in [
            dict(username="case_test"),
            dict(password=secrets.token_urlsafe(24)),
        ]:
            result = self.client.post("/api/auth/login", json=self.body | changes)
            self.assertEqual(result.status_code, 401)
        login = self.client.post(
            "/api/auth/login", json=self.body | dict(username="CASE_TEST.")
        )
        self.assertEqual(login.status_code, 200)
        self.assertNotIn(auth.COOKIE, self.client.cookies)
        with self.factory() as s:
            account = s.query(db.Account).one()
            self.assertTrue(
                secrets.compare_digest(
                    account.digest,
                    auth.password_hash(
                        auth.SecretStr(self.body["password"]),
                        account.salt,
                        account.iterations,
                    ),
                )
            )

    def test_rotating_cookie_and_revocation(self):
        self.client.post("/api/auth/register", json=self.body)
        login = self.client.post(
            "/api/auth/login", json=self.body | dict(remember_me=True)
        )
        self.assertEqual(login.status_code, 200)
        cookie = self.client.cookies[auth.COOKIE]
        for flag in ["Secure", "HttpOnly", "SameSite=strict", "Path=/api/auth"]:
            self.assertTrue(flag in login.headers["set-cookie"])
        self.assertFalse(cookie in login.text)
        self.assertEqual(self.client.post("/api/auth/restore").status_code, 403)
        self.assertEqual(
            self.client.post(
                "/api/auth/restore",
                headers=self.headers | {"Sec-Fetch-Site": "cross-site"},
            ).status_code,
            403,
        )
        self.restart()
        restored = self.restore()
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.json()["username"], "case_test.")
        rotated = self.client.cookies[auth.COOKIE]
        self.assertFalse(cookie == rotated)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.client.headers["Authorization"] = (
            "Bearer " + restored.json()["access_token"]
        )
        self.assertEqual(self.client.get("/api/auth/me").status_code, 200)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertNotIn(auth.COOKIE, self.client.cookies)
        self.restart()
        for secret in (cookie, rotated):
            self.client.cookies.set(auth.COOKIE, secret)
            self.assertIsNone(self.restore().json())

    def test_absolute_expiry(self):
        with patch("backend.auth.time", return_value=1000000):
            r = self.client.post(
                "/api/auth/register", json=self.body | dict(remember_me=True)
            )
            self.assertEqual(r.status_code, 200)
        with patch("backend.auth.time", return_value=1000000 + auth.LIFETIME + 1):
            self.assertIsNotNone(self.restore().json())
        with patch(
            "backend.auth.time", return_value=1000000 + auth.REMEMBER_SECONDS + 1
        ):
            self.assertIsNone(self.restore().json())
