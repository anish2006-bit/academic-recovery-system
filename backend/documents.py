from hashlib import sha256
import re
from typing import Literal
from sqlalchemy import select
from sqlalchemy.orm import Session
from .db import Document

Kind = Literal["notes", "assignment", "exam", "syllabus"]


def classify(text: str) -> Kind:
    for pattern, label in [
        (r"syllabus|course outline", "syllabus"),
        (r"examination|exam paper|maximum marks|question paper", "exam"),
        (r"assignment|homework", "assignment"),
    ]:
        if re.search(pattern, text, re.I):
            return label
    return "notes"


def find_duplicate(db: Session, course: int, digest: str) -> Document | None:
    return db.scalar(select(Document).filter_by(course_id=course, digest=digest))


def ingest(
    db: Session,
    course: int,
    source: str,
    data: bytes | str,
    pages: list[str],
    size: int = 200,
    overlap: int = 30,
    kind: Kind | None = None,
    year: int | None = None,
) -> Document:
    if not 0 <= overlap < size:
        raise ValueError(
            "Chunk size must be positive and overlap must be between zero and size minus one."
        )
    if not any(p.strip() for p in pages):
        raise ValueError(
            "No readable text found. Try local Windows OCR or a clearer PDF."
        )
    digest = sha256(data).hexdigest() if isinstance(data, bytes) else data
    existing = find_duplicate(db, course, digest)
    if existing:
        # Only fill gaps. Preserve the original metadata, citations and chunk boundaries.
        if len(pages) != len(existing.pages):
            return existing
        additions = [
            new if not old.strip() and new.strip() else ""
            for old, new in zip(existing.pages, pages, strict=True)
        ]
        if not any(additions):
            return existing
        pages = additions
    chunks = []
    for page, text in enumerate(pages, 1):
        words = text.split()
        for start in range(0, len(words), size - overlap):
            if len(chunks) >= 100_000:
                raise ValueError(
                    "Too many PDF chunks. Increase chunk size or reduce overlap."
                )
            chunks.append(
                dict(page=page, start=start, text=" ".join(words[start : start + size]))
            )
            if start + size >= len(words):
                break
    if existing:
        existing.pages = [
            new or old for old, new in zip(existing.pages, pages, strict=True)
        ]
        existing.chunks = sorted(
            existing.chunks + chunks, key=lambda row: (row["page"], row["start"])
        )
        db.flush()
        return existing
    doc = Document(
        course_id=course,
        digest=digest,
        source=source,
        kind=kind or classify(source + " " + " ".join(pages)[:2000]),
        year=year,
        pages=pages,
        chunks=chunks,
    )
    db.add(doc)
    db.flush()
    return doc
