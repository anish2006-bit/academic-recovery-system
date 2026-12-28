from unittest import TestCase
from fastapi.testclient import TestClient
from .main import app
from . import db
from tempfile import TemporaryDirectory
from pathlib import Path


class Routes(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        factory = db.database("sqlite:///" + (Path(temp.name) / "api.db").as_posix())
        self.addCleanup(factory.kw["bind"].dispose)

        def override():
            with factory.begin() as s:
                yield s

        app.dependency_overrides[db.session] = override
        self.addCleanup(app.dependency_overrides.pop, db.session)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.assertEqual(
            self.client.post("/api/courses", json={"name": "Math"}).status_code, 200
        )

    def test_flow(self):
        root = "/api/courses/1"
        post = self.client.post
        self.assertEqual(
            post(root + "/graph", json=[dict(name="A", requires=["B"])]).status_code,
            422,
        )
        self.assertFalse(self.client.get(root + "/graph").json()["nodes"])
        self.assertEqual(post(root + "/graph", json=[dict(name="A")]).status_code, 200)
        post(root + "/assessments", json=dict(student="u", topic="A", correct=False))
        profile = self.client.get(root + "/mastery?student=u").json()
        self.assertTrue(profile["topics"]["A"]["weak"])
        result = post(
            root + "/optimize",
            json=dict(
                student="u",
                available_minutes=15,
                topics=[dict(name="A", weight=1, mastery=0)],
            ),
        ).json()
        self.assertEqual(result["after"][0]["topic"], "A")
        report = post("/api/plans/1/recover", json=dict(session_id=1, status="missed"))
        self.assertEqual(report.json()["remaining"], 0)
        self.assertEqual(len(self.client.get("/api/plans/1/revisions").json()), 2)
