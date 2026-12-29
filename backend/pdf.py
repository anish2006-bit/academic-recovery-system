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
from pypdf import PageObject, PdfReader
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
    ocr: bool = False
    warning: str | None = None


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
    try:
        length = int(request.headers.get("content-length", "0"))
    except ValueError as exc:
        raise HTTPException(400, "Invalid Content-Length header.") from exc
    if length < 0:
        raise HTTPException(400, "Invalid Content-Length header.")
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


def scan_with_caption(page: PageObject, text: str) -> bool:
    """A page number or short heading can hide a scan or a vector drawing."""
    if len(text.split(maxsplit=15)) > 15 or not isinstance(page, PageObject):
        return False
    resources = page.get("/Resources")
    objects = resources.get_object().get("/XObject") if resources else None
    if objects:
        for ref in objects.get_object().values():
            obj = ref.get_object()
            if (
                obj.get("/Subtype") == "/Image"
                and max(obj.get("/Width", 0), obj.get("/Height", 0)) >= 1000
            ):
                return True
    contents = page.get_contents()
    return contents is not None and len(contents.get_data()) >= 64_000


def retry_scans(
    path: Path, results: dict[int, str | None], kind: str | None, budget: int
) -> int:
    """Spend a bounded second pass only on damaged scans. Keep the first on failure."""
    from . import documents, reprocess

    grouped: dict[str, list[int]] = {}
    for n, text in results.items():
        if not budget:
            break
        if not text or not text.strip():
            continue
        category = kind or documents.classify(text[:1200])
        if reprocess.needs_review(text, category):
            grouped.setdefault(category, []).append(n)
            budget -= 1
    for category, numbers in grouped.items():
        try:
            retry = recognize(
                path, numbers, long_edge=3200, reading_order=category == "exam"
            )
        except HTTPException:
            continue
        for n in numbers:
            if retry.get(n):
                results[n] = (
                    reprocess.improved_scan(results[n], retry[n], category)
                    or results[n]
                )
    return budget


def extract_pages(
    pdf: bytes | Upload, ocr: bool = True, *, kind: str | None = None
) -> list[Page]:
    if isinstance(pdf, bytes):
        if len(pdf) > MAX_BYTES:
            raise HTTPException(413, "PDF exceeds 100 MB.")
        with TemporaryDirectory() as folder:
            upload = Upload(Path(folder) / "input.pdf", None)
            upload.path.write_bytes(pdf)
            return extract_pages(upload, ocr, kind=kind)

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
            warning = None
            candidate = True
            try:
                page = reader.pages[i]
                if page.get("/Contents") is None and not page.get("/Annots"):
                    candidate = False
                else:
                    text = page.extract_text() or ""
                    candidate = not text.strip() or (
                        ocr and scan_with_caption(page, text)
                    )
            except Exception:
                # Retain text already obtained even if resource inspection fails.
                warning = f"Native extraction was incomplete on page {number}."
                pdf.warnings.append(warning)
            if candidate:
                candidates.append(number)
            total += len(text)
            if total > MAX_CHARS:
                raise HTTPException(
                    413, "PDF exceeds 10 million text characters. Split it locally."
                )
            pages.append(Page(page=number, text=text, warning=warning))
            pdf.report("Reading pages", number, count)

    if ocr and candidates:
        retry_budget = 4
        for start in range(0, len(candidates), OCR_BATCH):
            batch = candidates[start : start + OCR_BATCH]
            pdf.report("Local OCR", start, len(candidates))
            try:
                results = recognize(pdf.path, batch)
                retry_budget = retry_scans(pdf.path, results, kind, retry_budget)
            except HTTPException as exc:
                for number in batch:
                    pages[number - 1].warning = str(exc.detail)
                pdf.warnings.append(
                    f"{exc.detail} Check pages {batch[0]} to {batch[-1]}."
                )
                if exc.status_code == 504 and start + len(batch) < len(candidates):
                    continue
                if not any(page.text.strip() for page in pages):
                    raise
                for number in candidates[start + len(batch) :]:
                    pages[number - 1].warning = "Local OCR unavailable."
                break
            for number in batch:
                result = pages[number - 1]
                value = results.get(number)
                if value is None:
                    result.warning = f"Local OCR failed on page {number}."
                    pdf.warnings.append(result.warning)
                elif value.strip():
                    native = result.text
                    if native.strip():
                        # Keep digital equations exactly as encoded. Add only new OCR lines.
                        known = {line.strip() for line in native.splitlines()}
                        value = "\n".join(
                            line
                            for line in value.splitlines()
                            if line.strip() not in known
                        )
                        if not value.strip():
                            continue
                    total += len(value) + 1
                    if total > MAX_CHARS:
                        raise HTTPException(
                            413,
                            "PDF exceeds 10 million text characters. Split it locally.",
                        )
                    result.text = native + "\n" + value if native.strip() else value
                    result.ocr = True
                    pdf.ocr_pages.append(number)
            pdf.report("Local OCR", start + len(batch), len(candidates))
    from .quality import assess

    for page in pages:
        check = assess(page.text)
        if check.reason in {"check equation layout", "damaged equation glyphs"} or (
            page.ocr and not check.usable
        ):
            message = f"Page {page.page}: {check.reason}. Verify against the original."
            page.warning = message if not page.warning else page.warning + " " + message
            pdf.warnings.append(message)
    return pages


def preview(pdf: Incoming, ocr: bool = True) -> list[Page]:
    return extract_pages(pdf, ocr)
