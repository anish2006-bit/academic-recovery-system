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
