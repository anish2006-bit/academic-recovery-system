from collections import Counter
from math import log, sqrt
import re
from pydantic import BaseModel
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
    topic: str | None = None
    similarity: float = 0
    group: int


class Coverage(BaseModel):
    document_id: int
    unparsed_lines: int
    questions: int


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
        for page, text in enumerate(d.pages, 1):
            matches = list(pattern.finditer(text))
            stats.questions += len(matches)
            prefix = text[: matches[0].start()] if matches else text
            stats.unparsed_lines += sum(
                bool(line.strip()) for line in prefix.splitlines()
            )
            for i, m in enumerate(matches):
                end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
                body = text[m.start(2) : end].strip()
                marks = MARKS.findall(body)
                questions.append(
                    Question(
                        document_id=d.id,
                        page=page,
                        year=d.year,
                        number=m[1],
                        text=body,
                        marks=int(marks[0]) if len(marks) == 1 else None,
                        group=len(questions) + 1,
                    )
                )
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

        for j, name in enumerate(topics):
            score = cosine(j)
            if score > q.similarity:
                q.topic, q.similarity = name, score
        for j in range(i):
            if cosine(len(topics) + j) >= threshold:
                q.group = questions[j].group
                break
        if q.topic:
            frequency[q.topic] += 1
            if q.marks is not None:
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
