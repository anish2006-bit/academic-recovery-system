from unittest import TestCase
from unittest.mock import patch
from .public_tutor import PublicPrompt, generate
from .providers import Output, Generation, Item, Failure


class PublicTutorTests(TestCase):
    @patch.dict(
        "os.environ",
        dict(
            GEMINI_FREE_TIER_CONFIRMED="1",
            AI_PROVIDER="gemini",
            ALLOW_CLOUD="1",
            GEMINI_API_KEY="fixture",
            GEMINI_MODEL="gemini-3.1-flash-lite",
        ),
        clear=True,
    )
    @patch("backend.providers.Remote.generate")
    def test_consent(self, call):
        text = "Force equals mass times acceleration."
        request = PublicPrompt(
            question="Explain force", public_passage=text, task="flashcards"
        )
        self.assertTrue(generate(request).items)
        call.assert_not_called()
        request.consent_public_gemini = True
        call.return_value = Output(
            generation=Generation(
                items=[
                    Item(
                        content="How to calculate force?",
                        answer="Multiply mass by acceleration.",
                        sources=[1],
                        quotes=[text],
                    )
                ]
            )
        )
        for mode in ["beginner", "numerical", "diagnostic", "flashcards"]:
            body = PublicPrompt(**{**request.model_dump(), "task": mode})
            self.assertEqual(generate(body).status, "generated")
            self.assertFalse(call.call_args.kwargs["private"])
            self.assertNotIn("student", call.call_args.args[1])
        call.side_effect = Failure("rate_limited")
        self.assertEqual(generate(request).status, "rate_limited")
        with patch.dict("os.environ", {"GEMINI_FREE_TIER_CONFIRMED": "0"}):
            self.assertEqual(generate(request).status, "unavailable")
        with self.assertRaises(ValueError):
            PublicPrompt(**request.model_dump(), student="private")
