from io import BytesIO
from unittest import TestCase
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from .main import app

client = TestClient(app)


class ApiTests(TestCase):
    def setUp(self):
        self.a = dict(name="Mechanics", weight=1, mastery=0, minutes=15)
        self.b = dict(name="Brackets", weight=10, mastery=0, requires=["Mechanics"])

    def post(self, minutes=30):
        return client.post(
            "/api/plan", json=dict(available_minutes=minutes, topics=[self.b, self.a])
        )

    def test_dependencies(self):
        self.assertEqual(
            [s["topic"] for s in self.post().json()["sessions"]],
            ["Mechanics", "Brackets"],
        )

    def test_shortened_budget(self):
        plan = self.post(19).json()
        self.assertEqual(plan["unused_minutes"], 4)
        self.assertEqual(plan["deferred"], ["Brackets"])

    def test_no_time(self):
        self.assertEqual(self.post(0).json()["sessions"], [])

    def test_mastered(self):
        self.a["mastery"] = 0.9
        self.assertEqual(self.post().json()["sessions"][0]["topic"], "Brackets")

    def test_cycle(self):
        self.a["requires"] = ["Brackets"]
        self.assertEqual(self.post().status_code, 422)

    def test_missing(self):
        self.b["requires"] = ["Unknown"]
        self.assertEqual(self.post().status_code, 422)

    def test_invalid_score(self):
        self.a["mastery"] = 2
        self.assertEqual(self.post().status_code, 422)

    def test_bad_pdf(self):
        self.assertEqual(self.pdf(b"invalid").status_code, 422)

    def pdf(self, data):
        return client.post(
            "/api/pages", content=data, headers={"Content-Type": "application/pdf"}
        )

    def test_page_metadata(self):
        doc = PdfWriter()
        doc.add_blank_page(width=200, height=200)
        buffer = BytesIO()
        doc.write(buffer)
        self.assertEqual(self.pdf(buffer.getvalue()).json(), [{"page": 1, "text": ""}])

    def test_pdf_size_and_progress(self):
        from unittest.mock import patch
        from uuid import uuid4
        from . import pdf

        self.assertEqual(pdf.MAX_BYTES, 100_000_000)
        with patch.object(pdf, "MAX_BYTES", 4):
            self.assertEqual(self.pdf(b"12345").status_code, 413)
            self.assertEqual(self.pdf(b"1234").status_code, 422)
            self.assertEqual(
                client.post("/api/pages", content=iter([b"12", b"345"])).status_code,
                413,
            )
        key = uuid4()
        with patch.dict(
            pdf.active, {key: pdf.Progress(stage="Local OCR", completed=10, total=62)}
        ):

            def fetch(job):
                return client.get(
                    "/api/pdf-progress", headers={"X-Pdf-Job": str(job)}
                ).json()

            self.assertEqual(
                fetch(key), dict(stage="Local OCR", completed=10, total=62)
            )
            self.assertEqual(fetch(uuid4())["stage"], "Idle")
