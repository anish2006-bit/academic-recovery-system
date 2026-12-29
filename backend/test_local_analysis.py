"""Regression tests for damaged scans, assessment evidence and course boundaries."""

from unittest import TestCase
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256

from backend import cross, db, discovery, graph, providers, pyq, quality, reprocess


def paper(text: str, kind: str = "exam", course: int = 1) -> db.Document:
    return db.Document(
        id=course,
        course_id=course,
        source="paper.pdf",
        kind=kind,
        digest="test",
        pages=[text],
        chunks=[],
    )


class LocalAnalysisTests(TestCase):
    def test_math_corruption_and_native_notation(self):
        text = "Calculate the area under the curve using the following integral "
        self.assertTrue(quality.assess(text + r"A = \int_0^1 x^2 dx").usable)
        for damage in ("(cid:40)", "\ufffd", "\ue013", "???"):
            self.assertEqual(
                quality.assess(text + "A = " + damage).reason, "damaged equation glyphs"
            )

    def test_detached_windows_labels_and_allocation(self):
        source = (
            "1.\r\n2.\r\n(a)\r\n(b)\r\nExplain how DNA is copied during cell division."
        )
        self.assertTrue(reprocess.needs_review(source, "exam"))
        self.assertFalse(reprocess.needs_review(source, "notes"))
        self.assertEqual(
            reprocess.preserve_allocations("2+1+2+5=10", "2+1+2 = IO"), "2+1+2+5=10"
        )
        self.assertEqual(
            reprocess.preserve_allocations("2+1+2+5=10", "3+1+2 = IO"), "3+1+2 = IO"
        )

    def test_no_residual_marks_or_group_credit_for_first_part(self):
        d = paper(
            "Maximum marks: 50\nQuestion 1: Explain soil formation and erosion.\n"
            "(a) Describe the process of wind erosion.\n"
            "(b) Describe the role of water in erosion.\n[2+3+5]\n"
            "Question 2: Describe the different types of soil."
        )
        h = pyq.analyze([d], [])
        self.assertTrue(all(q.marks is None for q in h.questions))
        self.assertEqual(h.coverage[0].group_marks, {"1": 10})
        self.assertEqual(h.coverage[0].missing_marks, 40)

    def test_no_contamination_even_with_identical_questions(self):
        question = "1. Explain the effect of taxation on consumer demand."
        docs = [paper(question), paper(question, "assignment", 2)]
        self.assertFalse(cross.links(docs, pyq.analyze(docs[:1], []), [], None))

    def test_explicit_cues_beat_heading_order_and_cannot_form_cycle(self):
        nodes = [
            graph.Node(name=name) for name in ("Limits", "Derivatives", "Integrals")
        ]
        p = discovery.Passage(
            discovery.Reference(document_id=1, kind="notes", page=4),
            "Chapter 1: Derivatives\nChapter 2: Limits\nLimits are not required for Integrals.\n"
            "Limits must precede Derivatives. Derivatives are not needed for Limits.\n"
            "Derivatives must precede Integrals. Integrals must precede Limits.",
        )
        edges = discovery.propose(nodes, [p])
        self.assertEqual(
            [(e.parent, e.child) for e in edges],
            [("Limits", "Derivatives"), ("Derivatives", "Integrals")],
        )
        self.assertTrue(all(not n.requires for n in nodes))
        self.assertTrue(all(e.source.page == 4 for e in edges))

    def test_local_schema_quotes_are_verbatim(self):
        prompt = '{"evidence":[{"id":1,"text":"Drought reduces the water supply."}]}'
        fields = providers.local_schema(prompt, True)["$defs"]["Item"]["properties"]
        self.assertEqual(
            fields["quotes"]["items"]["enum"], ["Drought reduces the water supply."]
        )

    def test_review_and_manual_correction_preserve_source(self):
        factory = db.database("sqlite://")
        self.addCleanup(factory.kw["bind"].dispose)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "paper.pdf"
            path.write_bytes(b"fixture")
            correction = Path(directory) / "page.txt"
            correction.write_text(
                "The handwritten equation is y = 3x.", encoding="utf8"
            )
            with factory.begin() as session:
                session.add(db.Course(name="Geometry"))
                session.flush()
                d = paper("bad = ???", "notes")
                d.digest = sha256(path.read_bytes()).hexdigest()
                session.add(d)
            with patch.object(db, "database", return_value=factory), patch.object(
                reprocess, "PdfReader"
            ) as reader, patch.object(
                reprocess.ocr, "recognize", return_value={1: "???"}
            ) as recognize:
                reader.return_value.pages = [reader.return_value]
                reader.return_value.extract_text.return_value = ""
                for args in (
                    [],
                    [],
                    ["--document", "1", "--page", "1", "--correction", str(correction)],
                    [],
                ):
                    with patch(
                        "sys.argv", ["review", "1", directory, "--apply", *args]
                    ):
                        reprocess.main()
                recognize.assert_called_once()
            with factory.begin() as session:
                original = session.get(db.Document, 1)
                self.assertEqual(original.pages, ["bad = ???"])
                fixed = reprocess.effective(session, [original])[0]
                self.assertEqual(fixed.pages, [correction.read_text()])
                self.assertEqual(fixed.chunks[0]["page"], 1)

    def test_numbered_outline_and_evidence(self):
        p = discovery.Passage(
            discovery.Reference(document_id=7, kind="syllabus", page=2),
            "2.1 Market Equilibrium\n2.2 Price Elasticity",
        )
        found = discovery.discover([p], [], 5, None)
        self.assertEqual(
            {c.name for c in found}, {"Market equilibrium", "Price elasticity"}
        )
        self.assertTrue(all(c.evidence == [p.ref] for c in found))

    def test_different_stems_with_matching_subquestions(self):
        exam = paper(
            "Q1. Consider the recent history of regional food production and the effect of rainfall.\n"
            "(a) Explain how drought affects crop yield and soil moisture."
        )
        assignment = paper(
            "Q1. Consider the physical characteristics of desert landscapes and seasonal climate.\n"
            "(a) Describe how drought reduces soil moisture and crop yield.",
            "assignment",
        )
        assignment.id = 2
        matches = cross.links([exam, assignment], pyq.analyze([exam], []), [], None)
        self.assertTrue(matches)
        self.assertIn("drought", matches[0].shared)

    def test_retry_budget_and_original_preservation(self):
        from backend import pdf

        good = "Tax revenue increases as the taxable income of the population rises."
        scans = {1: good, 2: "x = ???", 3: "y = ???"}
        with patch.object(pdf, "recognize", return_value={2: good}) as retry:
            self.assertEqual(pdf.retry_scans(Path("scan.pdf"), scans, "notes", 1), 0)
            self.assertEqual(retry.call_args.args[1], [2])
            self.assertEqual(scans, {1: good, 2: good, 3: "y = ???"})

    def test_layout_warning_keeps_native_equation(self):
        report = quality.assess(
            "The kinetic term is given by H = p22m in this equation."
        )
        self.assertTrue(report.usable)
        self.assertEqual(report.reason, "check equation layout")

    def test_arithmetic_in_question_is_not_an_allocation(self):
        h = pyq.analyze(
            [paper("Q1. Evaluate this expression in the number system.\n2+3\n")], []
        )
        self.assertIsNone(h.questions[0].marks)

    def test_bad_handwriting_fragment_is_not_a_replacement(self):
        self.assertIsNone(reprocess.improved_scan("??? " * 100, "yes", "notes"))

    def test_quoted_support_in_each_local_format(self):
        prompt = (
            '{"evidence":[{"id":1,"text":"Demand increases when the price falls."}]}'
        )
        for options in [
            {"paired": True},
            {"paired": False, "derivation": True},
            {"paired": False, "explain": True},
        ]:
            schema = providers.local_schema(prompt, **options)
            item = schema["$defs"]["Item"]
            self.assertEqual(set(item["properties"]), set(item["required"]))
            self.assertEqual(
                item["properties"]["quotes"]["items"]["enum"],
                ["Demand increases when the price falls."],
            )

    def test_repaired_bracket_is_not_observed_credit(self):
        d = paper(
            "Full Marks: 20\n1. Explain the effects of rising prices.\n"
            "(a) Describe supply.\n(b) Describe demand.\nr 3+51"
        )
        history = pyq.analyze([d], [])
        coverage = history.coverage[0]
        self.assertEqual(
            (coverage.observed_marks, coverage.inferred_marks, coverage.missing_marks),
            (0, 8, 12),
        )
        self.assertTrue(all(q.marks_inferred for q in history.questions))

    def test_ambiguous_shared_stem_does_not_link_unrelated_subquestions(self):
        stem = "1. Study the effects of severe drought on agricultural production and regional food supply.\n"
        exam = paper(stem + "(a) Calculate the area of the affected region.")
        assignment = paper(
            stem + "(a) Discuss government policy on subsidies.", "assignment"
        )
        assignment.id = 2
        self.assertFalse(
            cross.links([exam, assignment], pyq.analyze([exam], []), [], None)
        )
