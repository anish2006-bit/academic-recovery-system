from unittest import TestCase
from unittest.mock import Mock, patch

from . import launch


class LauncherTests(TestCase):
    @patch("backend.launch.subprocess.Popen")
    @patch("backend.launch.occupied", return_value=True)
    def test_reuse_and_conflict(self, occupied, spawn):
        with patch("backend.launch.ready", return_value=True):
            self.assertEqual(launch.main(), 0)
        with patch("backend.launch.ready", return_value=False):
            self.assertEqual(launch.main(), 1)
        spawn.assert_not_called()

    @patch("backend.launch.occupied", return_value=False)
    def test_missing_dependencies(self, occupied):
        with patch("backend.launch.find_spec", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "fastapi"):
                launch.command(launch.API)
        with patch("backend.launch.shutil.which", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "Node"):
                launch.command(launch.UI)

    @patch("backend.launch.occupied", return_value=False)
    @patch("backend.launch.find_spec", return_value=True)
    @patch("backend.launch.shutil.which", return_value="node")
    @patch("backend.launch.VITE")
    @patch("backend.launch.ready", side_effect=[True, False])
    @patch("backend.launch.subprocess.Popen")
    def test_failed_ui_stops_only_new_backend(self, spawn, ready, vite, node, spec, occupied):
        backend = Mock()
        backend.poll.return_value = None
        ui = Mock()
        ui.poll.return_value = 1
        spawn.side_effect = [backend, ui]
        with patch.dict("os.environ", {"GEMINI_API_KEY": "fixture"}):
            self.assertEqual(launch.main(), 1)
        self.assertIn("--strictPort", spawn.call_args.args[0])
        self.assertNotIn("GEMINI_API_KEY", spawn.call_args.kwargs["env"])
        backend.terminate.assert_called_once()
        ui.terminate.assert_not_called()
