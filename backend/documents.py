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


def find_duplicate(db: Session, course: int, data: bytes) -> Document | None:
    return db.scalar(
        select(Document).filter_by(course_id=course, digest=sha256(data).hexdigest())
    )


def ingest(
    db: Session,
    course: int,
    source: str,
    data: bytes,
    pages: list[str],
    size: int = 200,
    overlap: int = 30,
    kind: Kind | None = None,
    year: int | None = None,
) -> Document:
    if not 0 <= overlap < size or not any(p.strip() for p in pages):
        raise ValueError("Require readable text and 0 <= overlap < chunk size")
    digest = sha256(data).hexdigest()
    existing = db.scalar(select(Document).filter_by(course_id=course, digest=digest))
    if existing:
        return existing
    chunks = []
    for page, text in enumerate(pages, 1):
        words = text.split()
        for start in range(0, len(words), size - overlap):
            chunks.append(
                dict(page=page, start=start, text=" ".join(words[start : start + size]))
            )
            if start + size >= len(words):
                break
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
