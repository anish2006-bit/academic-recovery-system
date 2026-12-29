"""Offline administrator tool. Only exact SHA-256 matches can supply replacements."""

import argparse, re
from hashlib import file_digest
from pathlib import Path
from sqlalchemy.orm import Session
from sqlalchemy import select, delete
from pypdf import PdfReader
from . import db, quality, ocr
from .pdf import OCR_BATCH


def needs_review(text: str, kind: str) -> bool:
    if not quality.assess(text).usable:
        return True
    if kind != "exam":
        return False
    text = "\n".join(text.splitlines())
    detached = re.findall(r"(?m)^[ \t]*(?:\d{1,2}\.|\([a-ziv]+\))[ \t]*$", text)
    broken = re.search(
        r"(?m)^[ \t]*(?:[rf]\s+\d+\+|[\[(]\d+(?:\+\d+)*\+\d+1\s*$)", text
    )
    return len(detached) >= 2 or bool(broken)


def better_layout(original: str, candidate: str) -> bool:
    """Reject reordered scans that lose legible marks or question labels."""
    labels = re.compile(r"^(?:\d{1,2}\.|\([a-ziv]+\))\s+\S", re.I | re.M)
    sums = re.compile(r"(?m)^[\[(rf] *\d+(?:\s*\+\s*\(?\d+)+")
    damaged = re.compile(r"(?m)^[\[(rf] *\d+(?:\+\d+)*\+\d+1\s*$|(?<=\d)4(?=\d.*1$)")

    def signals(text: str) -> tuple[int, int, int]:
        return (
            len(labels.findall(text)),
            len(sums.findall(text)),
            len(damaged.findall(text))
            + len(re.findall(r"(?m)^[rf] .*\+\d4\d1\s*$", text)),
        )

    old_labels, old_sums, old_errors = signals(original)
    labels_found, sums_found, errors = signals(candidate)
    return (
        sums_found >= old_sums
        and labels_found >= old_labels
        and (labels_found > old_labels or errors < old_errors)
    )


def preserve_allocations(original: str, candidate: str) -> str:
    """Prefer a unique, balanced sum over a truncated OCR reading."""
    from .pyq import mark_allocation

    sums = [
        s.strip()
        for s in original.splitlines()
        if re.fullmatch(r"\s*\d+(?:\s*\+\s*\d+)+\s*=\s*\d+\s*", s)
        and mark_allocation(s)
    ]
    rows = candidate.splitlines()
    for i, row in enumerate(rows):
        if not re.fullmatch(r"\s*\d+(?:\s*\+\s*\d+)+\s*=\s*[IlO0-9]+\s*", row):
            continue
        if mark_allocation(row):
            continue
        partial = mark_allocation(row.partition("=")[0])
        matches = [
            s for s in sums if partial and mark_allocation(s)[: len(partial)] == partial
        ]
        if (
            len(matches) == 1
            and len(sums) == 1
            and sum("=" in r and "+" in r for r in rows if re.match(r"^\s*\d+\s*\+", r))
            == 1
        ):
            rows[i] = matches[0]
    return "\n".join(rows)


def improved_scan(original: str, candidate: str, kind: str) -> str | None:
    if kind == "exam":
        candidate = preserve_allocations(original, candidate)
    old, new = quality.assess(original), quality.assess(candidate)
    if not new.usable:
        return None
    if new.reason == "short text" and len(original) > 2 * len(candidate):
        return None
    if new.reason == "short text" and len(candidate.splitlines()) > 1:
        words = quality.WORD.findall(candidate.casefold())
        lexicon = quality.vocabulary()
        if not lexicon or sum(w in lexicon for w in words) < len(words) * 0.6:
            return None
    if not old.usable:
        return candidate
    if len(candidate) < len(original) * 0.9 or new.score < old.score - 0.06:
        return None
    if kind == "exam" and better_layout(original, candidate):
        return candidate
    return None


def compare(
    doc: db.Document, path: Path, *, skip: set[int] | None = None
) -> dict[int, tuple[str, str]]:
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
            if (skip and number in skip) or not needs_review(current, doc.kind):
                continue
            candidates = []
            native_equation = False
            for mode in ("plain", "layout"):
                try:
                    text = page.extract_text(extraction_mode=mode) or ""
                except Exception:
                    continue
                if re.search(
                    r"[=]|[\u2200-\u22ff]|\\(?:frac|int|sum)\b", text
                ) and not quality.damaged_math(text):
                    native_equation = True
                if quality.assess(text).usable:
                    candidates.append((mode, text))
            if candidates:
                mode, text = max(candidates, key=lambda x: quality.assess(x[1]).score)
                if not quality.assess(current).usable or (
                    doc.kind == "exam" and better_layout(current, text)
                ):
                    changes[number] = (mode, text)
            elif not native_equation:
                retry.append(number)
    for start in range(0, len(retry), OCR_BATCH):
        batch = retry[start : start + OCR_BATCH]
        for n, text in ocr.recognize(
            path, batch, long_edge=3200, reading_order=doc.kind == "exam"
        ).items():
            if text is None:
                raise ValueError(
                    f"Local OCR failed on page {n}. Retry this page before applying changes."
                )
            better = improved_scan(doc.pages[n - 1], text, doc.kind)
            if better:
                changes[n] = ("windows-3200", better)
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
        if row.method == "checked-3200":
            continue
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
    parser.add_argument("--document", type=int)
    parser.add_argument("--page", type=int)
    parser.add_argument(
        "--correction",
        type=Path,
        help="UTF-8 text for one digest-verified page, requires --apply",
    )
    args = parser.parse_args()
    if args.correction and not (args.apply and args.document and args.page):
        parser.error("Use --apply --document ID --page N with --correction")
    if args.page is not None and (not args.document or args.page < 1 or args.reset):
        parser.error("Select a document and positive page for review or correction")
    factory = db.database(db.database_url())
    with factory.begin() as s:
        docs = list(s.scalars(select(db.Document).filter_by(course_id=args.course)))
        if args.document is not None:
            docs = [d for d in docs if d.id == args.document]
            if not docs or (args.page and args.page > len(docs[0].pages)):
                parser.error("Document or page not in this course")
        if args.reset:
            s.execute(
                delete(db.PageRepair).where(
                    db.PageRepair.method != "manual",
                    db.PageRepair.document_id.in_([d.id for d in docs]),
                )
            )
            return
        found = set()
        for doc, path in locate(args.directory, docs):
            found.add(doc.id)
            saved = {
                r.page: r
                for r in s.scalars(select(db.PageRepair).filter_by(document_id=doc.id))
            }
            if args.correction:
                if args.correction.stat().st_size > 400000:
                    parser.error("Correction exceeds 400 KB")
                text = args.correction.read_text(encoding="utf-8-sig").strip()
                if not text or "\x00" in text:
                    parser.error("Expected nonempty text")
                changes = {args.page: ("manual", text)}
            else:
                skip = set(saved)
                if args.page:
                    skip.update(set(range(1, len(doc.pages) + 1)) - {args.page})
                changes = compare(doc, path, skip=skip)
                if args.apply:
                    for page, original in enumerate(doc.pages, 1):
                        if page not in skip and needs_review(original, doc.kind):
                            changes.setdefault(page, ("checked-3200", ""))
            print(
                "document",
                doc.id,
                "candidates",
                sorted(n for n, v in changes.items() if v[0] != "checked-3200"),
            )
            if args.apply:
                for page, (method, text) in changes.items():
                    if page in saved:
                        saved[page].method, saved[page].text = method, text
                    else:
                        s.add(
                            db.PageRepair(
                                document_id=doc.id, page=page, method=method, text=text
                            )
                        )
        print("No matching original", sorted({d.id for d in docs} - found))


if __name__ == "__main__":
    main()
