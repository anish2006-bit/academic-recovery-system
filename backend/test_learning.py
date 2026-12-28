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
