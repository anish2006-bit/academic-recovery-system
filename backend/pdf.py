"""Bounded PDF upload, native text extraction and local Windows OCR."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, Request
from pydantic import BaseModel, UUID4
from pypdf import PdfReader
from starlette.concurrency import run_in_threadpool

from .ocr import recognize

MAX_BYTES = 100_000_000
MAX_PAGES = 500
MAX_CHARS = 10_000_000
OCR_BATCH = 10
slots = BoundedSemaphore(2)
PDF_BODY = {
    "requestBody": {
        "required": True,
        "content": {
            "application/pdf": {"schema": {"type": "string", "format": "binary"}}
        },
    }
}


class Page(BaseModel):
    page: int
    text: str


class Progress(BaseModel):
    stage: str
    completed: int = 0
    total: int = 0


# Random, per-upload capability. No names, page text or durable state.
active: dict[UUID, Progress] = {}


def progress(x_pdf_job: Annotated[UUID4, Header()]) -> Progress:
    return active.get(x_pdf_job, Progress(stage="Idle"))


@dataclass
class Upload:
    path: Path
    job: UUID | None
    digest: str = ""
    ocr_pages: list[int] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def report(self, stage: str, completed: int = 0, total: int = 0) -> None:
        if self.job:
            active[self.job] = Progress(stage=stage, completed=completed, total=total)


async def receive(
    request: Request, x_pdf_job: Annotated[UUID4 | None, Header()] = None
) -> AsyncIterator[Upload]:
    length = int(request.headers.get("content-length", "0"))
    if length > MAX_BYTES:
        raise HTTPException(413, "PDF exceeds 100 MB. Split the document locally.")
    if x_pdf_job in active:
        raise HTTPException(409, "This PDF upload is already running.")
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Two PDFs are already processing. Retry shortly.")
    try:
        with TemporaryDirectory(prefix="recovery-pdf-") as folder:
            upload = Upload(Path(folder) / "input.pdf", x_pdf_job)
            upload.report("Receiving PDF")
            digest = sha256()
            count = 0
            with upload.path.open("wb") as out:
                async for chunk in request.stream():
                    count += len(chunk)
                    if count > MAX_BYTES:
                        raise HTTPException(
                            413, "PDF exceeds 100 MB. Split the document locally."
                        )
                    digest.update(chunk)
                    await run_in_threadpool(out.write, chunk)
            if not count:
                raise HTTPException(422, "The uploaded PDF is empty.")
            upload.digest = digest.hexdigest()
            yield upload
    finally:
        if x_pdf_job:
            active.pop(x_pdf_job, None)
        slots.release()


Incoming = Annotated[Upload, Depends(receive)]


def extract_pages(pdf: bytes | Upload, ocr: bool = True) -> list[Page]:
    if isinstance(pdf, bytes):
        if len(pdf) > MAX_BYTES:
            raise HTTPException(413, "PDF exceeds 100 MB.")
        with TemporaryDirectory() as folder:
            upload = Upload(Path(folder) / "input.pdf", None)
            upload.path.write_bytes(pdf)
            return extract_pages(upload, ocr)

    pages: list[Page] = []
    candidates: list[int] = []
    total = 0
    pdf.report("Opening PDF")
    with pdf.path.open("rb") as stream:
        try:
            reader = PdfReader(stream)
            if reader.is_encrypted:
                raise HTTPException(
                    422, "Password-protected PDF. Unlock it locally first."
                )
            count = len(reader.pages)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                422, "Invalid or damaged PDF. Export a fresh copy locally."
            ) from exc
        if not count:
            raise HTTPException(422, "The PDF contains no pages.")
        if count > MAX_PAGES:
            raise HTTPException(413, "PDF exceeds 500 pages. Split it locally.")
        for i in range(count):
            number = i + 1
            text = ""
            blank = False
            try:
                page = reader.pages[i]
                blank = page.get("/Contents") is None and not page.get("/Annots")
                if not blank:
                    text = page.extract_text() or ""
            except Exception:
                # A malformed page must not invalidate the other page references.
                pdf.warnings.append(f"Native extraction failed on page {number}.")
            if not blank and not text.strip():
                candidates.append(number)
            total += len(text)
            if total > MAX_CHARS:
                raise HTTPException(
                    413, "PDF exceeds 10 million text characters. Split it locally."
                )
            pages.append(Page(page=number, text=text))
            pdf.report("Reading pages", number, count)

    if ocr and candidates:
        for start in range(0, len(candidates), OCR_BATCH):
            batch = candidates[start : start + OCR_BATCH]
            pdf.report("Local OCR", start, len(candidates))
            try:
                results = recognize(pdf.path, batch)
            except HTTPException as exc:
                if not any(page.text.strip() for page in pages):
                    raise
                pdf.warnings.append(
                    f"{exc.detail} Some pages remain unindexed. Retry with OCR."
                )
                break
            for number in batch:
                value = results.get(number)
                if value is None:
                    pdf.warnings.append(f"Local OCR failed on page {number}.")
                elif value.strip():
                    total += len(value)
                    if total > MAX_CHARS:
                        raise HTTPException(
                            413,
                            "PDF exceeds 10 million text characters. Split it locally.",
                        )
                    pages[number - 1].text = value
                    pdf.ocr_pages.append(number)
            pdf.report("Local OCR", start + len(batch), len(candidates))
    return pages


def preview(pdf: Incoming, ocr: bool = True) -> list[Page]:
    return extract_pages(pdf, ocr)
