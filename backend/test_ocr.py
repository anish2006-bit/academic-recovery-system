import os, subprocess, base64
from io import BytesIO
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
    @patch("backend.pdf.recognize", return_value={2: "scan"})
    @patch("backend.pdf.PdfReader")
    def test_mixed(self, reader, recognize):
        from unittest.mock import Mock

        reader.return_value.is_encrypted = False
        reader.return_value.pages = [Mock(), Mock()]
        for page, text in zip(reader.return_value.pages, ["original", ""]):
            page.extract_text.return_value = text
        self.assertEqual(extract_pages(b"x")[1].text, "")
        recognize.assert_not_called()
        pages = extract_pages(b"x", ocr=True)
        self.assertEqual(
            [(p.page, p.text) for p in pages], [(1, "original"), (2, "scan")]
        )
        recognize.assert_called_once_with(b"x", [2])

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
        self.assertFalse(extract_pages(data)[1].text)
        pages = extract_pages(data, ocr=True)
        self.assertEqual(pages[1].page, 2)
        self.assertIn("academic recovery", pages[1].text.lower())
