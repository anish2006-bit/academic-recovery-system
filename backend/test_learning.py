from unittest import TestCase
from .db import Document
from .pyq import analyze


class Learning(TestCase):
    def test_history(self):
        h = analyze(
            [
                Document(id=1, year=2023, pages=["Q1. define force (5 marks)"]),
                Document(id=2, year=2024, pages=["2) Define force"]),
            ],
            ["Force", "Energy"],
        )
        self.assertEqual(h.known_marks, {"Force": 5})
        self.assertEqual(h.weighted_counts["Force"], 1.8)
        self.assertIsNone(h.questions[1].marks)
        self.assertEqual(h.questions[1].group, 1)

    def test_attempts(self):
        from .mastery import record
        from . import db

        factory = db.database("sqlite://")
        self.addCleanup(factory.kw["bind"].dispose)
        with factory.begin() as s:
            s.add(db.Course(name="Course"))
            s.flush()
            topic = db.Topic(course_id=1, name="Force", requires=[])
            s.add(topic)
            s.flush()
            first = record(s, "a", topic.id, True)
            second = record(s, "a", topic.id, False)
            self.assertAlmostEqual(second.beta_mean, 0.5)
            self.assertLess(second.bkt, first.bkt)
            self.assertEqual(
                s.query(db.Attempt).filter_by(topic_id=topic.id).count(), 2
            )
