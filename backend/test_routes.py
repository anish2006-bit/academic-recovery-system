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
        self.factory = factory
        self.client = TestClient(app)
        self.client.headers["Authorization"] = self.register("alice")
        self.addCleanup(self.client.close)
        self.assertEqual(
            self.client.post("/api/courses", json={"name": "Math"}).status_code, 200
        )

    def register(self, username):
        response = self.client.post(
            "/api/auth/register",
            json=dict(username=username, password="long synthetic passphrase"),
        )
        self.assertEqual(response.status_code, 200)
        return "Bearer " + response.json()["access_token"]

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

    def test_pdf_pipeline(self):
        from io import BytesIO
        from pypdf import PdfWriter
        from pypdf.generic import NameObject, DecodedStreamObject, DictionaryObject

        writer = PdfWriter()
        writer.add_blank_page(width=300, height=300)

        def upload():
            buffer = BytesIO()
            writer.write(buffer)
            return self.client.post(
                "/api/courses/1/documents?source=exam&kind=exam&year=2025",
                content=buffer.getvalue(),
                headers={"Content-Type": "application/pdf"},
            )

        self.assertEqual(upload().status_code, 422)
        page = writer.add_blank_page(width=300, height=300)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 10 100 Td (1. Explain force [4 marks]) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
        first = upload().json()
        self.assertEqual(first["empty_pages"], [1])
        self.assertFalse(first["duplicate"])
        self.assertTrue(upload().json()["duplicate"])
        path = "/api/courses/1/documents/1"
        self.assertIn("force", self.client.get(path + "/pages").json()[1]["text"])
        self.assertEqual(
            self.client.patch(path, json={"year": 2024}).json()["year"], 2024
        )
        self.assertEqual(
            self.client.get("/api/courses/1/pyq?years=2025").json()["papers"], 0
        )
        self.assertEqual(
            self.client.get("/api/courses/1/pyq?years=2025&years=2024").json()[
                "coverage"
            ][0]["questions"],
            1,
        )
        self.assertEqual(
            self.client.get("/api/courses/1/pyq?pattern=parenthesized").json()[
                "coverage"
            ][0]["unparsed_lines"],
            1,
        )
        from .semantic import model_path

        if model_path():
            self.assertEqual(
                self.client.get("/api/courses/1/search?q=force&hybrid=true").json()[0][
                    "page"
                ],
                2,
            )
        self.assertEqual(
            self.client.get("/api/courses/1/search?q=force").json()[0]["page"], 2
        )
        self.assertEqual(
            self.client.get("/api/courses/1/pyq").json()["questions"][0]["marks"], 4
        )

        self.assertEqual(
            self.client.patch(path, json={"kind": "notes", "year": None}).json()[
                "kind"
            ],
            "notes",
        )
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path + "/pages").status_code, 404)

    def test_ai_routes(self):
        from importlib.util import find_spec
        from .main import app
        from pathlib import Path
        import json

        spec = json.loads(
            (Path(__file__).resolve().parents[1] / "openapi.json").read_text()
        )
        self.assertEqual(app.openapi(), spec)
        self.assertEqual(self.client.get("/api/ai/status").status_code, 200)
        root = "/api/courses/1/ai/"
        for path in ["ask", "search"]:
            response = self.client.post(root + path, json={"text": "force"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                response.json(),
                (
                    []
                    if path == "search"
                    else dict(status="insufficient", sources=[], items=[], tokens=None)
                ),
            )
        lesson = dict(text="quiz me", topic="Force", student="s")
        result = self.client.post(root + "workflow", json=dict(lesson=lesson)).json()
        self.assertEqual(
            result["engine"], "langgraph" if find_spec("langgraph") else "python"
        )
        self.assertEqual(result["log"], ["route", "inspect", "quiz"])
        self.assertEqual(
            self.client.post(root + "tutor", json=lesson).json()["difficulty"],
            "foundation",
        )
        self.assertEqual(
            self.client.post(
                "/api/ai/solve", json=dict(topics=[], available_minutes=1)
            ).status_code,
            422,
        )
        problem = dict(
            method="exact",
            available_minutes=30,
            topics=[dict(name="A", weight=1, mastery=0)],
        )
        self.assertEqual(
            self.client.post("/api/ai/solve", json=problem).json()["status"], "exact"
        )

    def test_courses_and_plans(self):
        root = "/api/courses/1"
        date = "2027-01-02T12:00:00+05:30"
        second = self.client.post(
            "/api/courses", json=dict(name="Other", exam_at=date)
        ).json()
        self.assertEqual(second["exam_at"], date)
        self.client.patch(root, json=dict(exam_at=date, daily_minutes=80))
        updated = self.client.patch(root, json=dict(name="New")).json()
        self.assertEqual(
            (updated["name"], updated["exam_at"], updated["daily_minutes"]),
            ("New", date, 80),
        )
        self.assertIsNone(
            self.client.patch(root, json=dict(exam_at=None)).json()["exam_at"]
        )
        self.assertEqual(
            self.client.patch(root, json=dict(exam_at="2027-01-01T10:00")).status_code,
            422,
        )
        plan = self.client.post(
            root + "/optimize",
            json=dict(
                student="s",
                available_minutes=15,
                topics=[dict(name="A", mastery=0, weight=1, minutes=15)],
            ),
        ).json()
        self.assertEqual(
            self.client.get(root + "/plans?student=s").json()[0]["latest"], plan
        )
        self.assertFalse(self.client.get(root + "/plans?student=t").json())
        self.client.post(
            "/api/plans/1/recover", json=dict(session_id=1, status="completed")
        )
        self.assertEqual(
            self.client.get(root + "/plans?student=s").json()[0]["status"], "completed"
        )
        self.assertEqual(self.client.delete(root).status_code, 204)
        self.assertEqual(self.client.get("/api/courses").json(), [second])
        self.assertEqual(self.client.get("/api/plans/1/revisions").status_code, 404)

    def test_diagnostics_and_renaming(self):
        root = "/api/courses/1"
        graph = root + "/graph"
        bank = root + "/diagnostics"
        self.client.post(
            graph, json=[dict(name="A"), dict(name="B", requires=["A"]), dict(name="C")]
        )
        self.assertEqual(self.client.delete(graph + "/A").status_code, 409)
        self.assertEqual(self.client.delete(graph + "/C").status_code, 204)
        self.client.patch(graph + "/B", json=dict(reasons={"A": "foundation"}))
        self.assertEqual(
            self.client.patch(graph + "/A", json=dict(requires=["B"])).status_code, 422
        )
        question = self.client.post(
            bank,
            json=dict(
                topic="A",
                text="1+1?",
                choices=["1", "2"],
                correct_index=1,
                rubric="addition",
            ),
        ).json()
        self.assertNotIn("correct_index", question)
        self.assertEqual(self.client.get(bank).json(), [question])
        url = bank + "/1/grade"
        self.assertEqual(
            self.client.post(url, json=dict(student="u", choice=2)).status_code, 422
        )
        self.assertTrue(
            self.client.post(url, json=dict(student="u", choice=1)).json()["correct"]
        )
        plan = self.client.post(
            root + "/optimize",
            json=dict(
                student="u",
                available_minutes=30,
                topics=[dict(name="A", weight=1, minutes=15, mastery=0)],
            ),
        ).json()
        renamed = self.client.patch(graph + "/A", json={"name": "Z"}).json()
        self.assertEqual(renamed["reasons"], {"B": {"Z": "foundation"}})
        self.assertEqual(self.client.get(bank).json()[0]["topic"], "Z")
        self.assertEqual(
            self.client.get(root + "/mastery?student=u").json()["topics"]["Z"][
                "correct"
            ],
            1,
        )
        self.assertEqual(
            self.client.post(
                "/api/plans/1/recover",
                json=dict(session_id=plan["after"][0]["id"], status="missed"),
            ).json()["after"][0]["topic"],
            "Z",
        )
        self.assertEqual(self.client.delete(root).status_code, 204)

    def test_read_only_comparison(self):
        root = "/api/courses/1"
        request = dict(
            student="s",
            available_minutes=45,
            break_minutes=5,
            revision_minutes=5,
            topics=[
                dict(name="A", weight=2, mastery=0, minutes=15),
                dict(name="B", weight=4, mastery=0, minutes=15),
            ],
        )
        self.client.post(
            root + "/graph", json=[dict(name="A"), dict(name="B", requires=["A"])]
        )
        self.assertEqual(
            self.client.post(root + "/compare", json=request).status_code, 422
        )
        request["topics"][1]["requires"] = ["A"]
        self.client.post(
            root + "/assessments", json=dict(student="s", topic="A", correct=True)
        )
        self.assertEqual(self.client.get("/api/students").json(), ["s"])
        before = self.client.get(root + "/mastery?student=s").json()
        comparison = self.client.post(
            root + "/compare?lost_minutes=30", json=request
        ).json()
        self.assertEqual(set(comparison), {"equal", "priority", "marginal", "dp"})
        for measurement in comparison.values():
            self.assertGreaterEqual(measurement["runtime_ms"], 0)
            self.assertEqual(measurement["constraint_violations"], 0)
            self.assertAlmostEqual(measurement["utilization_pct"], 100 * 30 / 45)
            self.assertEqual(measurement["recovery"]["allocation"]["sessions"], [])
        self.assertEqual(
            self.client.post(
                root + "/compare?lost_minutes=46", json=request
            ).status_code,
            422,
        )
        self.assertEqual(self.client.get(root + "/plans?student=s").json(), [])
        self.assertEqual(self.client.get(root + "/mastery?student=s").json(), before)
        saved = self.client.post(root + "/optimize", json=request).json()
        self.assertEqual(comparison["marginal"]["allocation"], saved["allocation"])

    def test_login_logout_expiry(self):
        from unittest.mock import patch

        self.assertEqual(self.client.get("/api/auth/me").json(), {"username": "alice"})
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 204)
        self.assertEqual(self.client.get("/api/courses").status_code, 401)
        self.client.headers.pop("Authorization")
        self.assertEqual(self.client.get("/api/courses").status_code, 401)
        body = dict(username="Alice", password="another wrong passphrase")
        self.assertEqual(
            self.client.post("/api/auth/login", json=body).status_code, 401
        )
        body["password"] = "long synthetic passphrase"
        login = self.client.post("/api/auth/login", json=body)
        self.assertEqual(login.headers["Cache-Control"], "no-store")
        token = login.json()["access_token"]
        self.client.headers["Authorization"] = "Bearer " + token
        self.assertEqual(self.client.get("/api/courses").status_code, 200)
        with patch("backend.auth.time", return_value=login.json()["expires_at"] + 1):
            self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        with self.factory() as s:
            self.assertNotEqual(s.query(db.Login).one().digest, token.encode())
            self.assertNotEqual(
                s.query(db.Account).one().digest, body["password"].encode()
            )
        bad = self.client.post(
            "/api/auth/register", json={"password": "never echo this"}
        )
        self.assertNotIn("never echo this", bad.text)

    def test_access_boundaries(self):
        from .assign_course import assign

        root = "/api/courses/1"
        self.client.post(
            root + "/optimize",
            json=dict(
                student="alice",
                available_minutes=30,
                topics=[dict(name="A", weight=1, mastery=0)],
            ),
        )
        self.client.headers["Authorization"] = self.register("bob")
        self.assertFalse(self.client.get("/api/courses").json())
        self.assertFalse(self.client.get("/api/students").json())
        for url in [
            root + "/documents",
            root + "/graph",
            root + "/diagnostics",
            root + "/mastery?student=alice",
            "/api/plans/1/revisions",
        ]:
            self.assertEqual(self.client.get(url).status_code, 404, url)
        self.assertEqual(
            self.client.post(root + "/ai/ask", json={"text": "secret"}).status_code, 404
        )
        self.assertEqual(
            self.client.post(
                "/api/plans/1/recover", json={"session_id": 1, "status": "missed"}
            ).status_code,
            404,
        )
        self.assertEqual(self.client.delete(root).status_code, 404)
        with self.factory.begin() as s:
            s.add(db.Course(name="Legacy"))
        self.assertFalse(self.client.get("/api/courses").json())
        with self.factory.begin() as s:
            assign(s, 2, "bob")
            with self.assertRaises(ValueError):
                assign(s, 1, "bob")
        self.assertEqual(
            [c["name"] for c in self.client.get("/api/courses").json()], ["Legacy"]
        )

    def test_lectures(self):
        from unittest.mock import patch

        url = "/api/courses/1/lectures"
        for link in [
            "https://evil.test/watch?v=12345678901",
            "https://youtu.be/invalid",
        ]:
            self.assertEqual(
                self.client.post(
                    url + "/youtube", json=dict(url=link, source="L")
                ).status_code,
                422,
            )
        video = "https://youtu.be/12345678901"
        data = "WEBVTT\n\n00:00:00.000 --> 00:00:10.100\nMotion\n\n00:01:05.500 --> 00:01:10.000\nStudy force"
        with patch.dict(
            "os.environ",
            {"YOUTUBE_ACCOUNT_ID": "1", "YOUTUBE_CAPTION_TOKEN": "fixture"},
        ), patch("backend.lectures.fetch_caption", return_value=data):
            saved = self.client.post(
                url + "/youtube", json=dict(url=video, source="L")
            ).json()
        self.assertTrue(saved["transcript"])
        self.assertTrue(
            self.client.post(
                url + "/transcript",
                params=dict(url=video, source="L"),
                content=data,
                headers={"Content-Type": "text/plain"},
            ).json()["duplicate"]
        )
        hit = self.client.get(url + "/recommend?topic=force").json()[0]
        self.assertEqual((hit["start_seconds"], hit["video_id"]), (65.5, "12345678901"))
        self.assertEqual(
            self.client.get("/api/courses/1/search?q=force").json()[0]["end_seconds"],
            70,
        )
        self.client.headers["Authorization"] = self.register("other")
        self.assertEqual(
            self.client.get(url + "/recommend?topic=force").status_code, 404
        )

    def test_recording(self):
        from unittest.mock import patch
        from types import SimpleNamespace

        root = "/api/courses/1/lectures"

        def upload(data):
            return self.client.post(
                root + "/recording?source=audio",
                content=data,
                headers={"Content-Type": "application/octet-stream"},
            )

        self.assertEqual(upload(b"").status_code, 422)
        with patch.dict("os.environ", {"WHISPER_MODEL_DIR": ""}):
            self.assertEqual(upload(b"audio").status_code, 503)
        with patch.dict("os.environ", {"WHISPER_MODEL_DIR": "mock"}), patch(
            "backend.recordings.Path.is_file", return_value=True
        ), patch("backend.recordings.local_model") as model:
            model.return_value.transcribe.return_value = (
                [SimpleNamespace(start=3.0, end=5.0, text="Gravity")],
                SimpleNamespace(duration=6),
            )
            self.assertEqual(upload(b"audio").status_code, 200)
            self.assertEqual(
                self.client.get(root + "/recommend?topic=gravity").json()[0][
                    "start_seconds"
                ],
                3,
            )

    def test_revision_export(self):
        root = "/api/courses/1"
        self.client.post(
            root + "/lectures/transcript?source=notes",
            content="00:12 Force. F = ma.",
            headers={"Content-Type": "text/plain"},
        )
        for mode, expected in [
            ("formulas", "F = ma"),
            ("notes", "Key sentences"),
            ("examples", "12 N"),
        ]:
            response = self.client.get(
                root + "/revision", params=dict(topic="Force", mode=mode)
            )
            self.assertEqual(response.status_code, 200)
            self.assertIn(expected, response.text)
            self.assertIn("12 s", response.text)
            self.assertIn("attachment", response.headers["content-disposition"])
        self.assertEqual(
            self.client.get(root + "/revision?topic=unknown").status_code, 422
        )

    def test_calendar(self):
        root = "/api/courses/1"
        self.client.patch(root, json=dict(exam_at="2027-03-20T14:30:00+05:30"))
        plan = self.client.post(
            root + "/optimize",
            json=dict(
                student="s",
                available_minutes=60,
                break_minutes=5,
                revision_minutes=15,
                topics=[
                    dict(name=n, minutes=15, weight=1, mastery=0)
                    for n in ["A,B", "力" * 40]
                ],
            ),
        ).json()
        params = {"start_at": "2027-03-20T10:00:00+05:30"}
        path = "/api/plans/1/calendar.ics"
        initial = self.client.get(path, params=params)
        self.assertEqual(initial.status_code, 200)
        self.assertIn("DTSTART:20270320T043000Z", initial.text)
        self.assertIn("DTSTART:20270320T090000Z", initial.text)
        self.assertIn("Study break", initial.text)
        self.assertIn("Revision", initial.text)
        self.assertIn(r"A\,B", initial.text)
        self.assertTrue(all(len(line) <= 75 for line in initial.content.split(b"\r\n")))
        self.assertEqual(
            self.client.get(
                path, params={"start_at": "2027-03-20T10:00:00"}
            ).status_code,
            422,
        )
        self.client.post(
            "/api/plans/1/recover",
            json=dict(session_id=plan["after"][0]["id"], status="missed"),
        )
        updated = self.client.get(path, params=params).text
        self.assertIn("STATUS:CANCELLED", updated)
        self.assertIn("SEQUENCE:2", updated)
        self.assertEqual(
            self.client.get("/api/plans/1/agenda", params=params).json()["sequence"], 2
        )
        self.client.headers["Authorization"] = self.register("another")
        self.assertEqual(self.client.get(path, params=params).status_code, 404)

    def test_private_exports_and_public_consent(self):
        from unittest.mock import patch

        root = "/api/courses/1"
        public = "/api/ai/public-tutor"
        prompt = dict(question="Explain gravity", public_passage="Gravity attracts masses.")
        with patch("backend.providers.Remote.generate") as remote:
            self.assertEqual(self.client.post(public, json=prompt).json()["status"], "offline")
            self.assertEqual(self.client.post(public, json={**prompt, "course_id": 1}).status_code, 422)
            invalid = self.client.post(public, json={**prompt, "unexpected": "sensitive input"})
            self.assertEqual(invalid.status_code, 422)
            self.assertNotIn("sensitive input", invalid.text)
            binary = self.client.post(
                root + "/lectures/transcript?source=test",
                content=bytes([255]),
                headers={"Content-Type": "text/plain"},
            )
            self.assertEqual(binary.status_code, 422)
            self.client.headers["Authorization"] = self.register("outsider")
            for path in ["/lectures/recommend?topic=force", "/revision?topic=force"]:
                self.assertEqual(self.client.get(root + path).status_code, 404)
            response = self.client.post(
                root + "/lectures/transcript?source=test",
                content="Gravity attracts masses.",
                headers={"Content-Type": "text/plain"},
            )
            self.assertEqual(response.status_code, 404)
            del self.client.headers["Authorization"]
            self.assertEqual(self.client.post(public, json=prompt).status_code, 401)
            remote.assert_not_called()

    def test_pdf_scans_and_ocr_retry(self):
        from io import BytesIO
        from unittest.mock import patch
        from uuid import uuid4
        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, NameObject
        from .pdf import active

        writer = PdfWriter()
        for index in range(3):
            page = writer.add_blank_page(width=100, height=100)
            if index != 1:
                stream = DecodedStreamObject()
                stream.set_data(b"10 10 80 80 re f")
                page[NameObject("/Contents")] = writer._add_object(stream)
        output = BytesIO()
        writer.write(output)
        job = uuid4()
        root = "/api/courses/1/documents"
        def upload(params=""):
            return self.client.post(
                root + "?source=QM&kind=notes&size=200&overlap=30" + params,
                content=output.getvalue(),
                headers={"Content-Type":"application/pdf", "X-Pdf-Job":str(job)},
            )

        disabled = upload("&ocr=false")
        self.assertEqual(disabled.status_code, 422)
        self.assertIn("OCR", disabled.json()["detail"])
        with patch("backend.pdf.recognize", return_value={1:"Force",3:""}) as ocr:
            doc = upload().json()
            self.assertEqual(doc["empty_pages"], [2,3])
            self.assertEqual(doc["ocr_pages"], [1])
            self.assertEqual(ocr.call_args.args[1], [1,3])
            self.assertFalse(ocr.call_args.args[0].exists())
            self.assertNotIn(job, active)
        with patch("backend.pdf.recognize", return_value={1:"changed",3:"Momentum"}):
            retry = upload().json()
        self.assertTrue(retry["duplicate"])
        self.assertEqual(retry["id"], doc["id"])
        self.assertEqual(retry["empty_pages"], [2])
        pages = self.client.get(root+"/1/pages").json()
        self.assertEqual([p["text"] for p in pages], ["Force","","Momentum"])
        self.assertEqual(self.client.get("/api/courses/1/search?q=Momentum").json()[0]["page"],3)
        self.assertIn("overlap",upload("&overlap=200").json()["detail"])
