from collections import Counter
from math import log, sqrt
import re
from typing import Literal
from pydantic import BaseModel, Field
from .db import Document
from .retrieval import tokens

NUMBER = re.compile(
    r"^\s*(?:Q(?:uestion)?\s*\.?\s*)?(\d+[a-z]?)[.):]\s*(.+)", re.I | re.M
)
PATTERNS = {
    "standard": NUMBER,
    "parenthesized": re.compile(r"^[ \t]*\((\d+[a-z]?)\)[ \t]*(.+)", re.I | re.M),
    "numbered": re.compile(r"^[ \t]*(\d+[a-z]?)[ \t]+(.+)", re.I | re.M),
}
MARKS = re.compile(r"\b(\d+)\s*marks?\b", re.I)


class Question(BaseModel):
    document_id: int
    page: int
    year: int | None
    number: str
    text: str
    marks: int | None
    marks_inferred: bool = False
    topic: str | None = None
    similarity: float = 0
    group: int
    context: str = ""
    end_page: int | None = None


class MarkWarning(BaseModel):
    code: Literal["full_marks_mismatch", "marks_inferred"]
    expected: int | None
    parsed: int
    difference: int


class Coverage(BaseModel):
    document_id: int
    unparsed_lines: int
    questions: int
    full_marks: int | None = None
    parsed_marks: int = 0
    observed_marks: int = 0
    inferred_marks: int = 0
    missing_marks: int | None = None
    group_marks: dict[str, int] = Field(default_factory=dict)
    warnings: list[MarkWarning] = Field(default_factory=list)


class History(BaseModel):
    coverage: list[Coverage] = []
    questions: list[Question]
    frequency: dict[str, int]
    known_marks: dict[str, int]
    weighted_counts: dict[str, float]
    papers: int
    missing_marks: int
    missing_year: int
    unmatched: int
    warning: str = (
        "Historical sample only. Extraction and topic matches may be incomplete. Counts do not predict future exams."
    )


YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
MAIN = re.compile(
    r"^(?:(?:Q(?:uestion)?\s*\.?\s*)(\d{1,2})[.):]?\s*|\((\d{1,2})\)\s*|(\d{1,2}|[lI])[.):](?!\d)\s*|(\d{1,2})\s+(?=[A-Z][a-z]{2}|\([a-z]\)))(.+)?$",
    re.I,
)
SUB = re.compile(r"^(?:\(([a-z]|[ivx]{2,5})\)|([a-h])[.)])\s*(.*)$", re.I)
FULL_MARKS = re.compile(
    r"\b(?:full|maximum|max)\s+marks?\s*[:=\-]?\s*(\d{1,3})\b", re.I
)


def infer_year(doc: Document) -> int | None:
    if doc.year is not None:
        return doc.year
    # Restrict inference to filename and the first header, never the question body.
    header = "\n".join(doc.pages[0].splitlines()[:8]) if doc.pages else ""
    years = set(YEAR.findall((doc.source or "").replace("_", " ")))
    for line in header.splitlines():
        if re.search(
            r"exam|semester|session|date|term|autumn|spring|winter|summer|"
            r"assignment|mid[\s-]*sem|end[\s-]*sem|20\d\d\s*[-/]|,\s*20\d\d",
            line,
            re.I,
        ):
            years.update(YEAR.findall(line))
    return int(years.pop()) if len(years) == 1 else None


def marks(text: str) -> int | None:
    values = MARKS.findall(text)
    if not values:
        values = re.findall(r"\[(\d{1,2})\]\s*$", text)
    return int(values[0]) if len(values) == 1 and 0 < int(values[0]) <= 100 else None


def full_marks(doc: Document) -> int | None:
    headers = "\n".join("\n".join(page.splitlines()[:40]) for page in doc.pages[:2])
    headers = re.sub(r"\bfull\s+n/?larks\b", "Full Marks", headers, flags=re.I)
    values = {int(value) for value in FULL_MARKS.findall(headers)}
    return values.pop() if len(values) == 1 else None


def declared_mark_total(text: str) -> int | None:
    if "=" not in text:
        return None
    _, _, total = text.partition("=")
    total = re.sub(r"\b(?:I|l)O\b", "10", total, flags=re.I)
    return int(total) if re.fullmatch(r"\s*\d{1,3}\s*", total) else None


def mark_allocation(line: str, page: int | None = None) -> list[int] | None:
    raw = line.strip()
    if page is not None:
        raw = re.sub(rf"\]\s+{page}\s*$", "]", raw)

    damaged_open = bool(
        re.match(r"^(?:r|f)\s+", raw, re.I) or raw.startswith(("「", "『"))
    )
    if damaged_open:
        raw = re.sub(r"^(?:r|f)\s+", "[", raw, count=1, flags=re.I)
    raw = raw.translate(str.maketrans({"「": "[", "『": "[", "」": "]", "』": "]"}))
    raw = re.sub(r"J\s*$", "]", raw) if damaged_open else raw
    bracketed = raw.startswith(("[", "("))
    if bracketed and "+" in raw and raw.endswith("1"):
        raw = raw[:-1] + (")" if raw.startswith("(") else "]")
    wraps_expression = False
    if raw.startswith(("[", "(")) and raw.endswith(("]", ")")):
        stack = []
        for index, char in enumerate(raw):
            if char in "[(":
                stack.append("]" if char == "[" else ")")
            elif char in "])":
                if not stack or (
                    stack[-1] != char
                    and not (len(stack) == 1 and index == len(raw) - 1)
                ):
                    break
                stack.pop()
                if not stack:
                    wraps_expression = index == len(raw) - 1
                    break
    if wraps_expression:
        raw = raw[1:-1].strip()
    elif not bracketed:
        raw = raw.strip()

    declared = None
    if "=" in raw:
        declared = declared_mark_total(raw)
        raw, _, _ = raw.partition("=")

    product = re.fullmatch(r"\s*(\d{1,2})\s*[xX×]\s*(\d{1,2})\s*", raw)
    if product:
        value, count = map(int, product.groups())
        values = [value] * count if 1 <= count <= 20 else None
        if (
            value > 0
            and values is not None
            and (declared is None or sum(values) == declared)
        ):
            return values
    if damaged_open and "+" in raw:
        raw = re.sub(r"(?<=\d)4(?=\d)", "+", raw)
    pieces: list[str] = []
    depth = 0
    start = 0
    for index, char in enumerate(raw):
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth < 0:
                return None
        elif char == "+" and depth == 0:
            pieces.append(raw[start:index].strip())
            start = index + 1
    if depth:
        return None
    pieces.append(raw[start:].strip())

    values = []
    for piece in pieces:
        nested = re.fullmatch(r"\(\s*(\d{1,2})\s*\+\s*(\d{1,2})\s*\)", piece)
        if nested:
            values.append(sum(map(int, nested.groups())))
        elif re.fullmatch(r"\d{1,2}", piece):
            values.append(int(piece))
        else:
            return None
    if not values or any(value < 1 or value > 100 for value in values):
        return None
    if declared is not None and sum(values) != declared:
        return None
    if not bracketed and declared is None and len(values) < 2:
        return None
    return values


def reconcile_marks(questions: list[Question], stats: Coverage) -> None:
    # The paper header is a check, never evidence for a missing allocation.
    expected = stats.full_marks
    stats.parsed_marks = sum(q.marks or 0 for q in questions) + sum(
        stats.group_marks.values()
    )
    stats.observed_marks = stats.parsed_marks - stats.inferred_marks
    if expected is not None:
        stats.missing_marks = max(0, expected - stats.parsed_marks)
    if stats.inferred_marks:
        stats.warnings.append(
            MarkWarning(
                code="marks_inferred",
                expected=expected,
                parsed=stats.observed_marks,
                difference=stats.inferred_marks,
            )
        )
    if expected is not None and stats.parsed_marks != expected:
        stats.warnings.append(
            MarkWarning(
                code="full_marks_mismatch",
                expected=expected,
                parsed=stats.parsed_marks,
                difference=expected - stats.parsed_marks,
            )
        )


def split_questions(
    d: Document, pattern: re.Pattern, stats: Coverage
) -> list[Question]:
    from .quality import assess

    result = []
    year = infer_year(d)
    number = ""
    part = ""
    pending = ""
    stem = []
    lines = []
    first = last = 0
    group_start = 0
    detached = False

    def finish():
        nonlocal lines
        body = " ".join(lines).strip()
        if body and number and len(re.findall(r"[A-Za-z]{3,}", body)) >= 1:
            result.append(
                Question(
                    document_id=d.id,
                    page=first,
                    end_page=last,
                    year=year,
                    number=number + part,
                    text=body,
                    context=" ".join(stem),
                    marks=marks(body),
                    group=0,
                )
            )
        lines = []

    for page, raw in enumerate(d.pages, 1):
        if not assess(raw).usable:
            finish()
            number = part = pending = ""
            stats.unparsed_lines += len(raw.splitlines())
            continue
        rows = [l.strip() for l in raw.splitlines() if l.strip()]
        for j, line in enumerate(rows):
            if line == str(page) and (j == 0 or j == len(rows) - 1):
                continue
            if re.fullmatch(r"(?:part|section)\s+[A-Z](?:\s*[-:].*)?", line, re.I):
                finish()
                number = part = pending = ""
                stem = []
                detached = False
                continue
            if pattern is NUMBER:
                m = MAIN.match(line)
                sub = SUB.match(line)
            else:
                m = pattern.match(line)
                sub = None
            if m:
                if pattern is NUMBER:
                    label = next(v for v in m.groups()[:4] if v)
                    if label in ("l", "I"):
                        label = "1"
                    rest = m[5] or ""
                else:
                    label, rest = m[1], m[2]
                if not rest:
                    if pending:
                        detached = True
                        stats.unparsed_lines += 1
                    pending = label
                    continue
                if not re.search(r"[a-z]{2}", rest, re.I) and not sub:
                    m = None
                else:
                    finish()
                    number = label
                    pending = part = ""
                    detached = False
                    stem = []
                    group_start = len(result)
                    first = last = page
                    line = rest
                    sub = SUB.match(line) if pattern is NUMBER else None
            if sub:
                label = (sub[1] or sub[2]).lower()
                if not sub[3]:
                    stats.unparsed_lines += 1
                    continue
                if pending and label == "a" and not detached:
                    finish()
                    number, pending, part = pending, "", ""
                    group_start = len(result)
                    stem = []
                if not number:
                    stats.unparsed_lines += 1
                    continue
                if not part:
                    stem = lines
                    lines = []
                else:
                    finish()
                part = label
                first = last = page
                line = sub[3]
            detached_mark = re.fullmatch(r"\d{1,2}", line) and (
                j == len(rows) - 1
                or (
                    j + 1 < len(rows) and rows[j + 1] == str(page) and line != str(page)
                )
            )
            if (
                detached_mark
                and number
                and lines
                and int(line) > 0
                and (part or j + 1 < len(rows))
            ):
                finish()
                if len(result) > group_start and result[-1].marks is None:
                    result[-1].marks = int(line)
                continue
            if not number:
                if (
                    pending
                    and not detached
                    and j > 0
                    and re.fullmatch(r"\d{1,2}\.", rows[j - 1])
                    and not re.search(r"exam|course|department|semester", line, re.I)
                    and len(line) > 25
                ):
                    number, pending = pending, ""
                    first = last = page
                    group_start = len(result)
                else:
                    stats.unparsed_lines += 1
                    continue
            allocation = mark_allocation(line, page)
            inferred = 0
            if allocation and not re.search(
                r"[\[\]\u300c\u300d\u300e\u300f]|^[rf]\s+\d|\+\s*\d+.*=|^\(\d+\+.*1$",
                line,
                re.I,
            ):
                allocation = None
            if allocation and re.search(
                r"^(?:[rf]\s+|[\[(\u300c\u300e]).*\+\d+1$|^[rf]\s+\d.*\d4\d", line, re.I
            ):
                # A repaired closing glyph or operator makes the allocation uncertain.
                inferred = sum(allocation)
            if allocation is None and "+" in line:
                total = declared_mark_total(line)
                partial = mark_allocation(line.partition("=")[0], page)
                if total is not None and partial and sum(partial) < total:
                    inferred = total - sum(partial)
                    allocation = [total]
            if allocation is not None:
                finish()
                parts = result[group_start:]
                if (
                    not parts
                    or any(q.marks is not None for q in parts)
                    or number in stats.group_marks
                ):
                    stats.unparsed_lines += 1
                    continue
                stats.inferred_marks += inferred
                if len(parts) == len(allocation):
                    for question, value in zip(parts, allocation):
                        question.marks = value
                        question.marks_inferred = bool(inferred)
                elif (
                    len(parts) == len(allocation) + 1
                    and parts[1].number == number + "i"
                ):
                    for question, value in zip(parts[1:], allocation):
                        question.marks = value
                        question.marks_inferred = bool(inferred)
                else:
                    stats.group_marks[number] = sum(allocation)
                group_start = len(result)
                continue
            lines.append(line)
            last = page
    finish()
    stats.questions = len(result)
    return result


def analyze(
    papers: list[Document],
    topics: list[str],
    pattern: re.Pattern = NUMBER,
    decay: float = 0.8,
    threshold: float = 0.65,
) -> History:
    questions = []
    coverage = []
    for d in papers:
        stats = Coverage(document_id=d.id, unparsed_lines=0, questions=0)
        coverage.append(stats)
        paper_questions = split_questions(d, pattern, stats)
        stats.full_marks = full_marks(d)
        reconcile_marks(paper_questions, stats)
        questions.extend(paper_questions)
    from .evidence import best_topic, encoder

    vectorizer = encoder() if topics and questions else None
    corpus = [
        Counter(tokens(s)) for s in topics + [MARKS.sub("", q.text) for q in questions]
    ]
    df = Counter(t for c in corpus for t in c)
    vectors = []
    for c in corpus:
        v = {t: f * (1 + log((1 + len(corpus)) / (1 + df[t]))) for t, f in c.items()}
        norm = sqrt(sum(x * x for x in v.values())) or 1
        vectors.append({t: x / norm for t, x in v.items()})
    latest = max((q.year for q in questions if q.year), default=0)
    frequency, known, weighted = Counter(), Counter(), Counter()
    for i, q in enumerate(questions):
        vector = vectors[len(topics) + i]

        def cosine(j: int) -> float:
            return sum(x * vectors[j].get(t, 0) for t, x in vector.items())

        q.group = i + 1
        q.topic, q.similarity = best_topic(q.text, topics, vectorizer)
        if not q.topic and q.context:
            q.topic, q.similarity = best_topic(
                q.context + " " + q.text, topics, vectorizer
            )
        for j in range(max(0, i - 500), i):
            if cosine(len(topics) + j) >= threshold:
                q.group = questions[j].group
                break
        if q.topic:
            frequency[q.topic] += 1
            if q.marks is not None and not q.marks_inferred:
                known[q.topic] += q.marks
            if q.year:
                weighted[q.topic] += decay ** (latest - q.year)
    return History(
        questions=questions,
        coverage=coverage,
        papers=len(papers),
        frequency=frequency,
        known_marks=known,
        weighted_counts=weighted,
        missing_marks=sum(q.marks is None for q in questions),
        missing_year=sum(q.year is None for q in questions),
        unmatched=sum(q.topic is None for q in questions),
    )
