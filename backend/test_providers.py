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
        with self.assertRaises(Failure):
            self.local.generate("", "")
        self.assertEqual(post.call_count, 3)

    @patch("backend.providers.time.sleep")
    @patch("backend.providers.httpx.post")
    def test_rate_and_invalid(self, post, sleep):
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
