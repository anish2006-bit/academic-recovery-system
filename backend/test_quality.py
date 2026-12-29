from unittest import TestCase
from backend import db, quality, reprocess
from backend.retrieval import Search


class QualityTests(TestCase):
    def test_source_preservation(self):
        factory = db.database("sqlite://")
        self.addCleanup(factory.kw["bind"].dispose)
        with factory.begin() as s:
            s.add(db.Course(name="course"))
            s.flush()
            raw = "(cid:23) (cid:41) (cid:30) motion"
            doc = db.Document(
                course_id=1,
                source="scan",
                digest="unique",
                kind="notes",
                pages=[raw],
                chunks=[dict(page=1, start=0, text=raw)],
            )
            s.add(doc)
            s.flush()
            self.assertFalse(Search().query([doc], "motion"))
            s.add(
                db.PageRepair(
                    document_id=doc.id,
                    page=1,
                    text="Motion changes velocity",
                    method="layout",
                )
            )
            effective = reprocess.effective(s, [doc])
            self.assertEqual(Search().query(effective, "motion")[0].page, 1)
            self.assertEqual(doc.pages, [raw])
            self.assertFalse(quality.assess("zxv ttt qrx plk " * 8).usable)
