from unittest import TestCase
from unittest.mock import patch
from fastapi import HTTPException
from .revision import escape, compile_pdf, worked_product
from .tutor import Lesson, teach
from .semantic import Engine
from .db import Document


class RevisionTests(TestCase):
    def test_escaping(self):
        self.assertNotIn(r"\input", escape(r"\input{file}"))
        self.assertNotIn("^^", escape("^^5c"))
        with patch.dict("os.environ", {"ENABLE_LOCAL_PDF": "0"}), patch(
            "backend.revision.subprocess.run"
        ) as run:
            with self.assertRaises(HTTPException):
                compile_pdf("")
            run.assert_not_called()

    def test_worked_examples_use_valid_utf8_symbols(self):
        acceleration = worked_product("F=ma")
        resistance = worked_product("V=IR")
        self.assertIn("m/s²", acceleration)
        self.assertIn("Ω", resistance)
        self.assertIn("×", acceleration)
        self.assertIn("×", resistance)
        self.assertNotIn("?", acceleration + resistance)

    def test_extractive_flashcards_reject_filler_and_math_fragments(self):
        source = Document(
            id=1,
            source="notes",
            pages=[
                "Write down the Bohr-Sommerfeld quantization condition for a bound "
                "state obtained using WKB approximation."
            ],
            chunks=[
                dict(
                    page=1,
                    start=0,
                    text="Write down the Bohr-Sommerfeld quantization condition for a bound state obtained using WKB approximation.",
                )
            ],
        )
        lesson = Lesson(
            text="recall",
            topic="quantization",
            student="student",
            task="flashcards",
        )
        result = teach(lesson, [source], Engine(), None, 0.4).response
        self.assertTrue(result.items)
        self.assertNotEqual(result.items[0].answer, "down")
        self.assertIsNotNone(result.items[0].answer)
        self.assertGreaterEqual(len(result.items[0].answer.split()), 1)
        self.assertNotIn("λˆx4", result.items[0].content)

        fragments = Document(
            id=2,
            source="fragment",
            pages=["The answer is down."],
            chunks=[dict(page=1, start=0, text="The answer is down.")],
        )
        empty = teach(lesson, [fragments], Engine(), None, 0.4).response
        self.assertFalse(empty.items)

        broken_math = Document(
            id=3,
            source="equations",
            pages=[
                "The quartic oscillator is written as λˆx4 = H0, and the term "
                "describes the correction in the energy calculation."
            ],
            chunks=[
                dict(
                    page=1,
                    start=0,
                    text="The quartic oscillator is written as λˆx4 = H0.",
                )
            ],
        )
        no_math_card = teach(lesson, [broken_math], Engine(), None, 0.4).response
        self.assertFalse(no_math_card.items)
