from unittest import TestCase
from .tutor import Lesson, teach
from .semantic import Engine
from .db import Document


class Tutoring(TestCase):
    def test_steps(self):
        q = Lesson(
            text="define",
            topic="Physics",
            student="s",
            concepts=["force", "mass"],
            wait=True,
            task="diagnostic",
        )
        docs = [
            Document(
                id=1,
                source="a",
                chunks=[dict(text="force changes momentum", page=1, start=0)],
            )
        ]
        result = teach(q, docs, Engine(), None, 0.2)
        self.assertEqual(result.next_step, 1)
        self.assertEqual(result.response.items[0].answer, "force")
        self.assertEqual(result.response.status, "extractive")
        self.assertEqual(teach(q, docs, Engine(), None, 0.9).difficulty, "advanced")
        q.step = 1
        self.assertIsNone(teach(q, docs, Engine(), None, 0.2).next_step)

    def test_generated_card_validation(self):
        from unittest.mock import Mock
        from .providers import Generation, Item, Output

        provider = Mock()
        docs = [
            Document(
                id=2,
                source="a",
                chunks=[dict(text="force changes momentum", page=3, start=0)],
            )
        ]
        for mode in ["flashcards", "diagnostic", "practice"]:
            lesson = Lesson(student="s", topic="force", text="recall", task=mode)
            for solution, status in [
                (None, "invalid_response"),
                ("Momentum", "generated"),
            ]:
                provider.generate.return_value = Output(
                    generation=Generation(
                        items=[
                            Item(
                                content="What does force change?",
                                answer=solution,
                                sources=[1],
                                quotes=["force changes momentum"],
                            )
                        ]
                    )
                )
                result = teach(lesson, docs, Engine(), provider, 0.5)
                self.assertEqual(result.response.status, status)
