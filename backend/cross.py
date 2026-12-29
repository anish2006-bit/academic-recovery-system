"""Local source comparisons with explicit overlap, provenance and abstention."""

from collections import defaultdict
from math import sqrt
import re
from pydantic import BaseModel
from . import db, discovery, evidence, pyq, quality, semantic
from .retrieval import Hit
from .rag import course_scoped_documents

CATEGORIES = {
    "exam": r"\b(?:exams?|pyqs?|past papers?|previous.year papers?)\b",
    "assignment": r"\b(?:assignments?|homework|problem sets?)\b",
    "notes": r"\b(?:notes?|lectures?)\b",
    "transcript": r"\btranscripts?\b",
    "syllabus": r"\bsyllabus\b",
}
GENERIC_LINK_TERMS = {
    "system",
    "form",
    "detail",
    "explain",
    "within",
    "down",
    "order",
    "leading",
    "comment",
    "corresponding",
    "result",
    "given",
    "case",
    "value",
    "consider",
}


def link_overlap(left: str, right: str) -> tuple[set[str], float] | None:
    left_terms = evidence.terms(left)
    right_terms = evidence.terms(right)
    shared = left_terms & right_terms
    specific = shared - GENERIC_LINK_TERMS
    if len(specific) < 2 or (len(specific) == 2 and shared & GENERIC_LINK_TERMS):
        return None
    weight = lambda term: 0.1 if term in GENERIC_LINK_TERMS else 1.0
    numerator = sum(weight(term) for term in shared)
    left_norm = sum(weight(term) for term in left_terms)
    right_norm = sum(weight(term) for term in right_terms)
    lexical = numerator / sqrt(max(1.0, left_norm * right_norm))
    return shared, lexical


class Match(BaseModel):
    left: discovery.Reference
    question: str
    right: discovery.Reference
    other_question: str | None = None
    shared: list[str]
    score: float


class Comparison(BaseModel):
    status: str
    hits: list[Hit]
    missing: list[str]


def links(
    docs: list[db.Document],
    history: pyq.History,
    passages: list[discovery.Passage],
    vector,
) -> list[Match]:
    docs = course_scoped_documents(docs)
    allowed = {d.id for d in docs}
    exams = {d.id for d in docs if d.kind == "exam"}
    questions = [q for q in history.questions if q.document_id in exams]
    passages = [p for p in passages if p.ref.document_id in allowed]
    tasks = pyq.analyze([d for d in docs if d.kind == "assignment"], []).questions

    def item(q, kind):
        ref = discovery.Reference(document_id=q.document_id, page=q.page, kind=kind)
        return ref, q.number, q.context + " " + q.text

    bodies = {(q.document_id, q.number, q.page): q.text for q in tasks}
    pool = [item(q, "assignment") for q in tasks]
    pool.extend(
        (p.ref, None, p.text)
        for p in passages
        if p.ref.kind in {"notes", "transcript", "syllabus"}
    )
    years = {(q.document_id, q.page): q.year for q in questions}
    pool.extend(item(q, "exam") for q in questions)
    index = defaultdict(list)
    for i, (_, _, text) in enumerate(pool):
        for w in evidence.terms(text):
            if len(w) >= 4:
                index[w].append(i)
    results = []
    for q in questions:
        ref, number, text = item(q, "exam")
        common = defaultdict(set)
        for w in evidence.terms(text):
            for i in index.get(w, []):
                common[i].add(w)
        best = {}
        for i in sorted(common, key=lambda k: (-len(common[k]), k))[:50]:
            other, label, passage = pool[i]
            if other.kind == "exam":
                year = years[other.document_id, other.page]
                if (
                    not year
                    or not q.year
                    or year == q.year
                    or other.document_id <= q.document_id
                ):
                    continue
            left, right = text, passage
            overlap = link_overlap(left, right)
            if other.kind == "assignment":
                # A long common preamble can hide a strong match between subquestions.
                body = bodies[other.document_id, label, other.page]
                direct = link_overlap(q.text, body)
                if (
                    direct
                    and len(direct[0] - GENERIC_LINK_TERMS) >= 3
                    and (not overlap or direct[1] > overlap[1])
                ):
                    left, right, overlap = q.text, body, direct
                if not overlap or len(overlap[0] - GENERIC_LINK_TERMS) < 3:
                    continue
                direct_terms = evidence.terms(q.text) & evidence.terms(body)
                distinct = {
                    word
                    for word in direct_terms
                    if not any(
                        other_word != word and other_word.endswith(word)
                        for other_word in direct_terms
                    )
                }
                if len(distinct - GENERIC_LINK_TERMS) < 3:
                    continue
            if overlap is None:
                continue
            shared, lexical = overlap
            dense = evidence.similarity(left, right, vector)
            score = 0.55 * dense + 0.45 * lexical if vector else lexical
            if score < (0.42 if vector else 0.32):
                continue
            if other.kind not in best or best[other.kind].score < score:
                best[other.kind] = Match(
                    left=ref,
                    question=number,
                    right=other,
                    other_question=label,
                    shared=sorted(shared),
                    score=round(score, 3),
                )
        results.extend(best.values())
    return results


def requested(text: str) -> list[str]:
    return [
        kind for kind, pattern in CATEGORIES.items() if re.search(pattern, text, re.I)
    ]


def compare(
    engine: semantic.Engine, docs: list[db.Document], query: semantic.Query
) -> Comparison:
    docs = course_scoped_documents(docs)
    categories = requested(query.text)
    if not categories:
        categories = list(CATEGORIES)
    hits = []
    missing = []
    focus = evidence.terms(query.text)
    for kind in categories:
        sources = [
            d
            for d in docs
            if ("transcript" if d.chunks and d.chunks[0].get("transcript") else d.kind)
            == kind
        ]
        ranked = engine.search(
            sources, query.model_copy(update={"k": min(50, max(10, query.k))})
        )
        choices = []
        for hit in ranked:
            words = evidence.terms(hit.text)
            overlap = words & focus
            if not overlap or not quality.assess(hit.text).usable:
                continue
            if len(focus) > 1 and len(overlap) < 2:
                continue
            choices.append((len(overlap), hit))
        if choices:
            hits.append(max(choices, key=lambda x: (x[0], x[1].score))[1])
        else:
            missing.append(kind)
    status = (
        "supported"
        if len(hits) >= 2 and (not requested(query.text) or not missing)
        else "insufficient"
    )
    return Comparison(status=status, hits=hits, missing=missing)
