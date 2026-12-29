from unittest import TestCase
from unittest.mock import patch, Mock
import httpx
from .providers import Failure, Remote, select_provider


class Providers(TestCase):
    def setUp(self):
        self.local = Remote("ollama", "local")

    @patch("backend.providers.httpx.post")
    def test_private_and_credentials(self, post):
        with patch.dict(
            "os.environ",
            {"ALLOW_CLOUD": "1", "AI_PROVIDER": "gemini", "GEMINI_MODEL": "x"},
            clear=True,
        ):
            self.assertIsNone(select_provider())
            with self.assertRaises(Failure):
                Remote("gemini", "x").generate("", "", private=False)
            with self.assertRaises(Failure):
                Remote("gemini", "x").generate("", "")
        post.assert_not_called()

    @patch("backend.providers.httpx.post", side_effect=httpx.ReadTimeout("timeout"))
    def test_timeout(self, post):
        self.enterContext(patch("backend.providers.local_available", return_value=True))
        with self.assertRaises(Failure):
            self.local.generate("", "")
        self.assertEqual(post.call_count, 3)

    @patch("backend.providers.time.sleep")
    @patch("backend.providers.httpx.post")
    def test_rate_and_invalid(self, post, sleep):
        self.enterContext(patch("backend.providers.local_available", return_value=True))
        post.return_value = Mock(status_code=429)
        with self.assertRaisesRegex(Failure, "rate_limited"):
            self.local.generate("", "")
        post.return_value = Mock(status_code=200)
        post.return_value.json.return_value = {"message": {"content": "{}"}}
        with self.assertRaisesRegex(Failure, "invalid_response"):
            self.local.generate("", "")
        post.return_value.json.return_value = {
            "message": {"content": '{"items":[]}'},
            "eval_count": 9,
        }
        self.assertEqual(self.local.generate("", "").tokens, 9)

    @patch("backend.providers.httpx.get")
    def test_probe(self, get):
        from .providers import local_available

        get.return_value.json.return_value = {"models": [{"name": "math:latest"}]}
        self.assertTrue(local_available("math"))
        get.side_effect = httpx.ConnectError("offline")
        self.assertFalse(local_available("math"))

    @patch("backend.providers.httpx.post")
    def test_public_adapter(self, post):
        post.return_value = Mock(status_code=200)
        post.return_value.json.return_value = {
            "candidates": [{"content": {"parts": [{"text": '{"items":[]}'}]}}],
            "usageMetadata": {"totalTokenCount": 12},
        }
        with patch.dict(
            "os.environ", {"ALLOW_CLOUD": "1", "GEMINI_API_KEY": "fixture"}, clear=True
        ):
            provider = Remote("gemini", "gemini-3.1-flash-lite")
            with self.assertRaises(Failure):
                provider.generate("", "public", private=False)
            import os

            os.environ["GEMINI_FREE_TIER_CONFIRMED"] = "1"
            with self.assertRaises(Failure):
                Remote("gemini", "demo").generate("", "public", private=False)
            self.assertEqual(provider.generate("", "public", private=False).tokens, 12)
            with self.assertRaises(Failure):
                provider.generate("", "private")
            post.assert_called_once()
            import ssl

            context = post.call_args.kwargs["verify"]
            self.assertTrue(context.check_hostname)
            self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)

    @patch("backend.providers.httpx.post")
    @patch("backend.providers.local_available", return_value=False)
    def test_unverified_local_model(self, available, post):
        with self.assertRaises(Failure):
            self.local.generate("", "course material")
        post.assert_not_called()

    def test_local_settings(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from .providers import load_provider_settings
        import os

        with TemporaryDirectory() as folder, patch.dict(
            os.environ, {"GEMINI_MODEL": "existing"}, clear=True
        ):
            path = Path(folder) / ".env"
            load_provider_settings(path)
            path.write_text(
                "AI_PROVIDER=gemini\nGEMINI_MODEL=ignored\nGEMINI_API_KEY=\nALLOW_CLOUD=0\nUNRELATED=ignored\n",
                encoding="utf-8",
            )
            load_provider_settings(path)
            self.assertEqual(os.environ["AI_PROVIDER"], "gemini")
            self.assertEqual(os.environ["GEMINI_MODEL"], "existing")
            self.assertNotIn("GEMINI_API_KEY", os.environ)
            self.assertNotIn("UNRELATED", os.environ)
            self.assertIsNone(select_provider())
