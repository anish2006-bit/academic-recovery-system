from unittest import TestCase
from tempfile import TemporaryDirectory
from pathlib import Path
from . import db


class Storage(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.factory = db.database(
            "sqlite:///" + (Path(directory.name) / "test.db").as_posix()
        )
        self.addCleanup(self.factory.kw["bind"].dispose)
        self.s = self.factory()
        self.addCleanup(self.s.close)
        self.s.add(db.Course(name="Math"))
        self.s.commit()

    def test_persistence(self):
        with self.factory() as other:
            self.assertEqual(other.get(db.Course, 1).name, "Math")

    def test_documents(self):
        from .documents import ingest

        def add(pages):
            return ingest(self.s, 1, "exam paper", b"x", pages, 2, 1)

        with self.assertRaises(ValueError):
            add([" "])
        doc = add(["", "one two three"])
        self.assertEqual(doc.kind, "exam")
        self.assertEqual(doc.chunks[-1], dict(page=2, start=1, text="two three"))
        self.assertEqual(add(doc.pages).id, doc.id)
