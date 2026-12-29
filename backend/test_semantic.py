from unittest import TestCase
from unittest.mock import Mock
from .semantic import Engine, Query
from .db import Document


class SemanticTests(TestCase):
    def test_filters_and_duplicates(self):
        rows = [
            Document(
                id=i,
                kind="notes",
                source="s",
                year=2020 + i,
                chunks=[
                    dict(text=text, page=1, start=0)
                    for text in ["force", "force", "work"]
                ],
            )
            for i in [1, 2]
        ]
        encoder = Mock()
        encoder.encode.side_effect = lambda t: [
            float(t == "force"),
            float(t != "force"),
        ]
        ranker = Mock()
        ranker.predict.side_effect = lambda pairs: [
            float(text == "work") for _, text in pairs
        ]
        engine = Engine(encoder, ranker)
        q = Query(text="force", year=2022, mode="hybrid")
        self.assertEqual([h.document_id for h in engine.search(rows, q)], [2])
        self.assertEqual(engine.search(rows, q)[0].page, 1)
        self.assertEqual(encoder.encode.call_count, 2)
        q.mode = "bm25"
        q.text = "force work"
        q.rerank = True
        self.assertEqual(engine.search(rows, q)[0].text, "work")
        with self.assertRaises(RuntimeError):
            Engine().search(rows, Query(text="force", mode="dense"))

    def test_repeated_lecture_cues_retain_timestamps(self):
        doc = Document(
            id=1,
            source="lecture",
            chunks=[
                dict(text="Force", page=i, start=0, transcript=True, start_seconds=t)
                for i, t in enumerate([0, 15], 1)
            ],
        )
        hits = Engine().search([doc], Query(text="force", mode="bm25"))
        self.assertEqual([h.start_seconds for h in hits], [0, 15])
