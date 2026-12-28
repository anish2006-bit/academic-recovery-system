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

    def test_search(self):
        from .retrieval import Search
        from .documents import ingest
        from unittest.mock import Mock

        docs = [ingest(self.s, 1, "math", b"a", ["vectors", "matrix matrix"])]
        self.assertEqual(Search().query(docs, "Matrix!", 1)[0].page, 2)
        self.assertFalse(Search().query(docs, "plants"))
        encoder = Mock()
        encoder.encode.return_value = [1.0]
        engine = Search(encoder)
        for _ in range(2):
            self.assertEqual(engine.query(docs, "matrix")[0].page, 2)
        self.assertEqual(encoder.encode.call_count, 3)


class GraphTests(TestCase):
    def test_paths(self):
        from .graph import Node, analyze

        nodes = [Node(name="C", requires=["B"]), Node(name="B", requires=["A"])]
        self.assertEqual(analyze(nodes, set()).missing, ["A"])
        nodes.append(Node(name="A"))
        graph = analyze(nodes, {"B"}, ["C"])
        self.assertEqual(graph.path, ["C"])
        self.assertEqual(graph.closure["C"], ["A", "B"])
        nodes[-1].requires = ["C"]
        with self.assertRaises(ValueError):
            analyze(nodes, set())


class MigrationTests(TestCase):
    def test_existing_course(self):
        import sqlite3

        with TemporaryDirectory() as folder:
            filename = Path(folder) / "legacy.db"
            connection = sqlite3.connect(filename)
            connection.execute(
                "CREATE TABLE courses (id INTEGER PRIMARY KEY, name VARCHAR NOT NULL)"
            )
            connection.execute("INSERT INTO courses VALUES (42,'Existing')")
            connection.commit()
            connection.close()
            factory = db.database("sqlite:///" + filename.as_posix())
            try:
                with factory.begin() as session:
                    self.assertEqual(session.get(db.Course, 42).name, "Existing")
                    session.add(db.CourseSettings(course_id=42, daily_minutes=90))
                with factory() as session:
                    self.assertEqual(
                        session.query(db.CourseSettings).one().daily_minutes, 90
                    )
            finally:
                factory.kw["bind"].dispose()
