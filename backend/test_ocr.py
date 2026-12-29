import os, subprocess, base64
from io import BytesIO
from pathlib import Path
from unittest import TestCase, skipUnless
from unittest.mock import patch
from pypdf import PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
    NumberObject,
    EncodedStreamObject,
)
from .pdf import extract_pages


def scanned_pdf(jpeg: bytes) -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=600, height=150)
    page = writer.add_blank_page(width=600, height=150)
    image = EncodedStreamObject()
    image._data = jpeg
    for key, value in {
        "Type": "XObject",
        "Subtype": "Image",
        "ColorSpace": "DeviceRGB",
        "Filter": "DCTDecode",
    }.items():
        image[NameObject("/" + key)] = NameObject("/" + value)
    for key, value in {"Width": 1200, "Height": 300, "BitsPerComponent": 8}.items():
        image[NameObject("/" + key)] = NumberObject(value)
    page[NameObject("/Resources")] = DictionaryObject(
        {
            NameObject("/XObject"): DictionaryObject(
                {NameObject("/Scan"): writer._add_object(image)}
            )
        }
    )
    content = DecodedStreamObject()
    content.set_data(b"q 600 0 0 150 0 0 cm /Scan Do Q")
    page[NameObject("/Contents")] = writer._add_object(content)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class OCRTests(TestCase):
    def test_windows_ocr_resolves_relative_pdf_path(self):
        from .ocr import recognize
        from unittest.mock import Mock

        process = Mock(stdout=b'{"1":"recognized"}')
        with (
            patch("backend.ocr.sys.platform", "win32"),
            patch.dict("os.environ", {"SystemRoot": "C:\\Windows"}),
            patch("backend.ocr.subprocess.run", return_value=process) as run,
            patch.object(subprocess, "CREATE_NO_WINDOW", 0, create=True),
        ):
            self.assertEqual(recognize(Path("relative.pdf"), [1]), {1: "recognized"})
        command = run.call_args.args[0]
        pdf_path = command[command.index("-PdfPath") + 1]
        self.assertTrue(Path(pdf_path).is_absolute())

    def test_windows_ocr_is_blocked_off_windows(self):
        from .ocr import recognize
        from fastapi import HTTPException

        with (
            patch("backend.ocr.sys.platform", "linux"),
            patch("backend.ocr.subprocess.run") as run,
            self.assertRaises(HTTPException) as exc,
        ):
            recognize(Path("relative.pdf"), [1])
        self.assertEqual(exc.exception.status_code, 503)
        run.assert_not_called()

    @patch("backend.pdf.recognize", return_value={2: "scan"})
    @patch("backend.pdf.PdfReader")
    def test_mixed(self, reader, recognize):
        from unittest.mock import Mock

        reader.return_value.is_encrypted = False
        reader.return_value.pages = [Mock(), Mock()]
        for page, text in zip(reader.return_value.pages, ["original", ""]):
            page.extract_text.return_value = text
        self.assertEqual(extract_pages(b"x", ocr=False)[1].text, "")
        recognize.assert_not_called()
        pages = extract_pages(b"x", ocr=True)
        self.assertEqual(
            [(p.page, p.text) for p in pages], [(1, "original"), (2, "scan")]
        )
        self.assertEqual(recognize.call_args.args[1], [2])

    @skipUnless(os.name == "nt", "Windows OCR integration")
    def test_windows_scan(self):
        script = """
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new(1200,300)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([Drawing.Color]::White)
$graphics.DrawString('Academic recovery',[Drawing.Font]::new('Arial',66),[Drawing.Brushes]::Black,60,80)
$memory=[IO.MemoryStream]::new()
$bitmap.Save($memory,[Drawing.Imaging.ImageFormat]::Jpeg)
[Convert]::ToBase64String($memory.ToArray())
"""
        jpeg = base64.b64decode(
            subprocess.check_output(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                timeout=20,
            )
        )
        data = scanned_pdf(jpeg)
        self.assertFalse(extract_pages(data, ocr=False)[1].text)
        pages = extract_pages(data, ocr=True)
        self.assertEqual(pages[1].page, 2)
        self.assertIn("academic recovery", pages[1].text.lower())

    @patch("backend.pdf.recognize")
    @patch("backend.pdf.PdfReader")
    def test_partial_native_failure(self, reader, recognize):
        from unittest.mock import Mock
        from fastapi import HTTPException

        reader.return_value.is_encrypted = False
        reader.return_value.pages = [Mock(), Mock(), Mock()]
        first, second, third = reader.return_value.pages
        first.extract_text.return_value = "\u222b x\u00b2 dx = x\u00b3/3"
        second.extract_text.side_effect = ValueError("bad font")
        third.extract_text.return_value = "later evidence"
        recognize.side_effect = HTTPException(503, "Windows OCR unavailable")
        pages = extract_pages(b"x")
        self.assertEqual(pages[0].text, first.extract_text.return_value)
        self.assertEqual(pages[1].text, "")
        self.assertEqual(pages[2].page, 3)
        self.assertEqual(pages[2].text, "later evidence")
        self.assertEqual(recognize.call_args.args[1], [2])

    def test_large_document_and_page_limit(self):
        from fastapi import HTTPException

        writer = PdfWriter()
        for _ in range(201):
            writer.add_blank_page(width=100, height=100)
        out = BytesIO()
        writer.write(out)
        data = out.getvalue()
        self.assertEqual(len(extract_pages(data)), 201)
        for _ in range(300):
            writer.add_blank_page(width=100, height=100)
        out = BytesIO()
        writer.write(out)
        with self.assertRaises(HTTPException) as exc:
            extract_pages(out.getvalue())
        self.assertEqual(exc.exception.status_code, 413)

    @patch("backend.pdf.recognize", return_value={2: "E = mc2\nmore evidence"})
    def test_scanned_page_with_digital_caption(self, recognize):
        from pypdf import PageObject

        with patch.object(PageObject, "extract_text", return_value="E = mc2"):
            pages = extract_pages(scanned_pdf(b"placeholder"))
        self.assertEqual(pages[1].text, "E = mc2\nmore evidence")
        self.assertTrue(pages[1].ocr)
        self.assertEqual(recognize.call_args.args[1], [2])
