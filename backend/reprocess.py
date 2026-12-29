"""Offline administrator tool. Only exact SHA-256 matches can supply replacements."""

import argparse
from hashlib import file_digest
from pathlib import Path
from sqlalchemy.orm import Session
from sqlalchemy import select, delete
from pypdf import PdfReader
from . import db, quality, ocr
from .pdf import OCR_BATCH


def compare(doc: db.Document, path: Path) -> dict[int, tuple[str, str]]:
    with path.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != doc.digest:
            raise ValueError("PDF digest differs from the stored document")
        stream.seek(0)
        reader = PdfReader(stream)
        if len(reader.pages) != len(doc.pages):
            raise ValueError("Page counts differ")
        changes = {}
        retry = []
        for number, page in enumerate(reader.pages, 1):
            current = doc.pages[number - 1]
            candidates = []
            for mode in ("plain", "layout"):
                try:
                    text = page.extract_text(extraction_mode=mode) or ""
                except Exception:
                    continue
                if quality.assess(text).usable:
                    candidates.append((mode, text))
            if candidates:
                mode, text = max(candidates, key=lambda x: quality.assess(x[1]).score)
                if not quality.assess(current).usable:
                    changes[number] = (mode, text)
            elif not quality.assess(current).usable or doc.kind == "exam":
                retry.append(number)
    for start in range(0, len(retry), OCR_BATCH):
        batch = retry[start : start + OCR_BATCH]
        for n, text in ocr.recognize(path, batch, long_edge=3200).items():
            if not text:
                continue
            old = quality.assess(doc.pages[n - 1])
            new = quality.assess(text)
            if new.usable and (
                not old.usable
                or new.score > old.score + 0.04
                and len(text) >= len(doc.pages[n - 1]) * 0.9
            ):
                changes[n] = ("windows-3200", text)
    return changes


def locate(directory: Path, documents: list[db.Document]):
    pending = {d.digest: d for d in documents}
    for path in directory.glob("*.pdf"):
        if not pending:
            break
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 100_000_000:
            continue
        with path.open("rb") as f:
            doc = pending.pop(file_digest(f, "sha256").hexdigest(), None)
        if doc:
            yield doc, path


def effective(s: Session, docs: list[db.Document]) -> list[db.Document]:
    """Construct detached views so a read cannot write the overlay into originals."""
    if not docs:
        return []
    fixes = {}
    for row in s.scalars(
        select(db.PageRepair).where(db.PageRepair.document_id.in_([d.id for d in docs]))
    ):
        fixes.setdefault(row.document_id, {})[row.page] = row.text
    result = []
    for doc in docs:
        if doc.id not in fixes:
            result.append(doc)
            continue
        pages = list(doc.pages)
        chunks = [x for x in doc.chunks if x["page"] not in fixes[doc.id]]
        for number, text in fixes[doc.id].items():
            pages[number - 1] = text
            words = text.split()
            for start in range(0, len(words), 170):
                chunks.append(
                    dict(
                        page=number,
                        start=start,
                        text=" ".join(words[start : start + 200]),
                    )
                )
                if start + 200 >= len(words):
                    break
        result.append(
            db.Document(
                id=doc.id,
                course_id=doc.course_id,
                source=doc.source,
                kind=doc.kind,
                year=doc.year,
                digest=doc.digest,
                pages=pages,
                chunks=sorted(chunks, key=lambda x: (x["page"], x["start"])),
            )
        )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("course", type=int)
    parser.add_argument("directory", type=Path)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--apply", action="store_true")
    flags.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    factory = db.database(db.database_url())
    with factory.begin() as s:
        docs = list(s.scalars(select(db.Document).filter_by(course_id=args.course)))
        if args.reset:
            s.execute(
                delete(db.PageRepair).where(
                    db.PageRepair.document_id.in_([d.id for d in docs])
                )
            )
            return
        found = set()
        for doc, path in locate(args.directory, docs):
            found.add(doc.id)
            changes = compare(doc, path)
            print("document", doc.id, "candidates", sorted(changes))
            if args.apply:
                for page, (method, text) in changes.items():
                    saved = s.scalar(
                        select(db.PageRepair).filter_by(document_id=doc.id, page=page)
                    )
                    if not saved:
                        s.add(
                            db.PageRepair(
                                document_id=doc.id, page=page, method=method, text=text
                            )
                        )
        print("No matching original", sorted({d.id for d in docs} - found))


if __name__ == "__main__":
    main()
