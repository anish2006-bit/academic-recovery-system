from unittest import TestCase

from .db import Document
from .pyq import analyze, infer_year, mark_allocation


def paper(document_id: int, source: str, pages: list[str]) -> Document:
    return Document(
        id=document_id,
        source=source,
        kind="exam",
        year=None,
        digest=source,
        pages=pages,
        chunks=[],
    )


class PyqMarkTests(TestCase):
    def test_ocr_mark_bracket_normalization(self):
        self.assertEqual(mark_allocation("「5+5+5+15」"), [5, 5, 5, 15])
        self.assertEqual(mark_allocation("「2+2+3+3+51"), [2, 2, 3, 3, 5])
        self.assertEqual(mark_allocation("r 2+2+3+3+51"), [2, 2, 3, 3, 5])
        self.assertEqual(mark_allocation("r 2+2+3+3451"), [2, 2, 3, 3, 5])
        self.assertEqual(mark_allocation("f 2+2+4+2 J"), [2, 2, 4, 2])
        self.assertEqual(mark_allocation("[(2+3)+(5+2)]"), [5, 7])
        self.assertEqual(mark_allocation("1+1+1+2+1+3+1=IO"), [1, 1, 1, 2, 1, 3, 1])
        self.assertEqual(mark_allocation("[3 x 5=15]"), [3, 3, 3, 3, 3])

    def test_real_paper_mark_totals_and_page_footer(self):
        papers = [
            paper(
                1,
                "qm pyq 4.pdf",
                [
                    "Mid Semester Examination, Autumn 2023\nFull N/larks: 30\n"
                    "Q1. Answer the following short questions.\n"
                    "(a) Explain the first quantum-mechanics concept.\n"
                    "(b) Explain the second quantum-mechanics concept.\n"
                    "(c) Explain the third quantum-mechanics concept.\n"
                    "(d) Explain the fourth quantum-mechanics concept.\n"
                    "(e) Explain the fifth quantum-mechanics concept.\n"
                    "[3 x 5=15]\n"
                    "Q2. Solve the following problems.\n"
                    "(a) Explain the classical oscillator and its generalized coordinates.\n"
                    "(i) Find the first result.\n"
                    "(ii) Find the second result.\n"
                    "(iii) Find the third result.\n"
                    "(iv) Find the fourth result.\n"
                    "(v) Find the fifth result.\n"
                    "(vi) Find the sixth result.\n"
                    "(vii) Find the seventh result.\n"
                    "1+1+1=IO\n"
                    "(b) Derive the time evolution of two quantum operators.\n"
                    "5\n1"
                ],
            ),
            paper(
                2,
                "qm pyq 3.pdf",
                [
                    "End-Sem Autumn 2023\nFull Marks: 40\n"
                    "Q1. Explain the perturbation and calculate its correction.\n"
                    "(a) State the first result.\n(b) State the second result.\n"
                    "(c) State the third result.\n(d) State the fourth result.\n"
                    "[2+2+3+3]\n"
                    "Q2. Describe the free particle and its energy.\n"
                    "(a) Calculate the ground-state correction.\n"
                    "(b) Calculate the excited-state correction.\n"
                    "[2+4+4]\n"
                    "Q3. Explain the quantization condition and derive its consequence.\n"
                    "(a) Find the momentum.\n(b) Perform the integration.\n"
                    "(c) Find the energy eigenvalues.\n"
                    "f 2+2+4+2 J\n"
                    "Q4. Explain the hydrogen transition and scattering cross-section.\n"
                    "(a) Explain the forbidden transition.\n"
                    "(b) Define spontaneous emission.\n"
                    "(c) Define the scattering cross-section.\n"
                    "[3+3+4]"
                ],
            ),
            paper(
                3,
                "qm pyq2.pdf",
                [
                    "Mid-Sem Autumn 2024\nFull Marks: 30\n"
                    "Q1. Explain the quantum state and its energy.\n"
                    "(a) State the first result.\n(b) State the second result.\n"
                    "(c) State the third result.\n(d) State the fourth result.\n"
                    "(e) State the fifth result.\n"
                    "r 2+2+3+3451\n"
                    "Q2. Describe the infinite well and its wave function.\n"
                    "(a) State the uncertainty principle.\n"
                    "(b) Explain the Bell inequality.\n"
                    "(c) Find the minimum energy.\n"
                    "(d) Derive the energy spectrum.\n"
                    "(e) Apply perturbation theory."
                ],
            ),
            paper(
                4,
                "qm pyq.pdf",
                [
                    "End-Sem Autumn 2024\nFull Marks: 40\n"
                    "Q1. Explain the variational method and WKB approximation.\n"
                    "(a) State the basis of the variational approach.\n"
                    "(b) Describe the trial wave function.\n"
                    "(c) State the extremum condition.\n"
                    "(d) State the WKB condition.\n"
                    "(e) Compare the ground-state estimates.\n"
                    "[2+5+3+3+(5+2)]\n"
                    "Q2. Explain the electric-field perturbation.\n"
                    "(a) Write the perturbation Hamiltonian.\n"
                    "(b) Sketch the hydrogen energy levels.\n"
                    "(c) Find the transition probability.\n"
                    "[4+4+4]\n"
                    "Q3. Prove the scattering probability result.\n"
                    "(a) Show reflection symmetry.\n(b) Show probability conservation.\n"
                    "[4+4]"
                ],
            ),
        ]
        expected = [30, 40, 30, 40]
        for doc, total in zip(papers, expected, strict=True):
            with self.subTest(source=doc.source):
                result = analyze([doc], [])
                coverage = result.coverage[0]
                self.assertEqual(coverage.full_marks, total)
                if doc.source == "qm pyq2.pdf":
                    self.assertEqual(coverage.inferred_marks, 15)
                    self.assertEqual(coverage.observed_marks, 0)
                    self.assertEqual(coverage.missing_marks, 15)
                    self.assertTrue(all(q.marks is None for q in result.questions[5:]))
                else:
                    self.assertEqual(coverage.parsed_marks, total)
                    self.assertEqual(coverage.missing_marks, 0)
                self.assertEqual(sum(q.marks or 0 for q in result.questions)
                                 + sum(coverage.group_marks.values()), coverage.parsed_marks)
                if doc.source == "qm pyq 4.pdf":
                    self.assertEqual(coverage.inferred_marks, 7)
                    self.assertEqual(coverage.warnings[0].code, "marks_inferred")

    def test_mismatch_is_reported_structurally(self):
        doc = paper(
            1,
            "partial.pdf",
            [
                "Exam\nFull Marks: 40\n"
                "Q1. Explain the wave function and its physical meaning.\n"
                "[10]"
            ],
        )
        warning = analyze([doc], []).coverage[0].warnings[0]
        self.assertEqual(
            warning.model_dump(),
            {
                "code": "full_marks_mismatch",
                "expected": 40,
                "parsed": 10,
                "difference": 30,
            },
        )

    def test_partial_allocation_and_full_marks_mismatch_are_both_reported(self):
        doc = paper(
            1,
            "incomplete.pdf",
            [
                "Exam\nFull Marks: 40\n"
                "Q1. Explain the first quantum mechanics concept.\n"
                "1+1=5\n"
                "Q2. Explain the second quantum mechanics concept.\n"
                "Q3. Explain the third quantum mechanics concept."
            ],
        )
        coverage = analyze([doc], []).coverage[0]
        self.assertEqual(
            [warning.code for warning in coverage.warnings],
            ["marks_inferred", "full_marks_mismatch"],
        )
        self.assertEqual(coverage.parsed_marks, 5)

    def test_autumn_assignment_year(self):
        doc = paper(
            1,
            "QM_A2.pdf",
            ["Quantum Mechanics (Autumn 2026)\nQ1. Explain perturbation theory."],
        )
        self.assertEqual(infer_year(doc), 2026)
