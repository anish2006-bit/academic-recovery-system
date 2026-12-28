from unittest import TestCase
from unittest.mock import patch
from fastapi import HTTPException
from .revision import escape, compile_pdf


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
