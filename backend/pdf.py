from io import BytesIO
from .ocr import recognize
from fastapi import Body, HTTPException
from pydantic import BaseModel
from pypdf import PdfReader


class Page(BaseModel):
    page: int
    text: str


def extract_pages(
    pdf: bytes = Body(media_type="application/pdf"), ocr: bool = False
) -> list[Page]:
    if len(pdf) > 10_000_000:
        raise HTTPException(413, "Maximum PDF size is 10 MB")
    try:
        reader = PdfReader(BytesIO(pdf))
        if reader.is_encrypted or len(reader.pages) > 200:
            raise HTTPException(422, "Use an unencrypted PDF of up to 200 pages")
        pages = [
            Page(page=i, text=page.extract_text() or "")
            for i, page in enumerate(reader.pages, 1)
        ]
        if ocr:
            blank = [page.page for page in pages if not page.text.strip()]
            if blank:
                for number, text in recognize(pdf, blank).items():
                    pages[number - 1].text = text
        return pages
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Could not read this PDF") from exc
