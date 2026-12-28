import os
from functools import lru_cache
from typing import Annotated
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import db, documents, graph, mastery, pyq, recovery, retrieval
from .planner import Name
from .pdf import extract_pages

router = APIRouter(prefix="/api")
DB = Annotated[Session, Depends(db.session)]


class CourseInput(BaseModel):
    name: Name


class CourseView(CourseInput):
    id: int


@router.post("/courses")
def create_course(body: CourseInput, s: DB) -> CourseView:
    row = db.Course(name=body.name)
    s.add(row)
    s.flush()
    return CourseView.model_validate(row, from_attributes=True)


@router.get("/courses")
def courses(s: DB) -> list[CourseView]:
    return [
        CourseView.model_validate(c, from_attributes=True)
        for c in s.scalars(select(db.Course).order_by(db.Course.id))
    ]


def course_id(course: int, s: DB) -> int:
    if not s.get(db.Course, course):
        raise HTTPException(404, "Unknown course")
    return course


Course = Annotated[int, Depends(course_id)]
root = "/courses/{course}"


class DocumentView(BaseModel):
    id: int
    source: str
    kind: documents.Kind
    year: int | None
    pages: int
    empty_pages: list[int]
    chunks: int


def view(d: db.Document) -> DocumentView:
    return DocumentView(
        id=d.id,
        source=d.source,
        kind=d.kind,
        year=d.year,
        pages=len(d.pages),
        empty_pages=[i for i, t in enumerate(d.pages, 1) if not t.strip()],
        chunks=len(d.chunks),
    )


@router.post(root + "/documents")
def upload(
    c: Course,
    s: DB,
    source: Name,
    pdf: bytes = Body(media_type="application/pdf"),
    kind: documents.Kind | None = None,
    year: int | None = Query(None, ge=1000, le=9999),
    size: int = Query(200, ge=1, le=1000),
    overlap: int = Query(30, ge=0),
) -> DocumentView:
    pages = extract_pages(pdf)
    if overlap >= size or size - overlap < max(1, size // 10):
        raise HTTPException(422, "Require a chunk stride of at least 10%")
    return view(
        documents.ingest(
            s, c, source, pdf, [p.text for p in pages], size, overlap, kind, year
        )
    )


def resources(s: Session, c: int) -> list[db.Document]:
    return list(
        s.scalars(select(db.Document).filter_by(course_id=c).order_by(db.Document.id))
    )


@router.get(root + "/documents")
def documents_list(c: Course, s: DB) -> list[DocumentView]:
    return [view(d) for d in resources(s, c)]


@lru_cache
def hybrid_engine() -> retrieval.Search:
    try:
        return retrieval.Search(retrieval.LocalEncoder(os.environ["LOCAL_EMBEDDINGS"]))
    except (ImportError, KeyError, OSError, ValueError) as exc:
        raise HTTPException(
            503, "Configure a local model and optional dependencies"
        ) from exc


@router.get(root + "/search")
def search(
    c: Course, s: DB, q: Name, k: int = Query(5, ge=1, le=50), hybrid: bool = False
) -> list[retrieval.Hit]:
    engine = hybrid_engine() if hybrid else retrieval.Search()
    return engine.query(resources(s, c), q, k)


def topics(s: Session, c: int) -> list[db.Topic]:
    return list(
        s.scalars(select(db.Topic).filter_by(course_id=c).order_by(db.Topic.id))
    )


def scores(s: Session, c: int, student: str) -> list[db.Mastery]:
    return list(
        s.scalars(
            select(db.Mastery)
            .join(db.Topic)
            .where(db.Topic.course_id == c, db.Mastery.student == student)
            .order_by(db.Mastery.topic_id)
        )
    )


@router.get(root + "/graph")
def get_graph(
    c: Course,
    s: DB,
    student: Name | None = None,
    target: list[str] | None = Query(None),
) -> graph.Graph:
    known = (
        {m.topic_id for m in scores(s, c, student) if m.knowledge >= 0.8}
        if student
        else set()
    )
    rows = topics(s, c)
    return graph.analyze(
        [graph.Node.model_validate(t, from_attributes=True) for t in rows],
        {t.name for t in rows if t.id in known},
        target,
    )


@router.post(root + "/graph")
def update_graph(
    c: Course,
    s: DB,
    nodes: Annotated[list[graph.Node], Body(min_length=1, max_length=40)],
) -> graph.Graph:
    existing = {t.name: t for t in topics(s, c)}
    if len({t.name for t in nodes}) != len(nodes):
        raise HTTPException(422, "Duplicate topic")
    for node in nodes:
        if node.name in existing:
            existing[node.name].requires = node.requires
        else:
            s.add(db.Topic(course_id=c, **node.model_dump()))
    s.flush()
    result = get_graph(c, s, None, None)
    if result.missing or len(result.nodes) > 40:
        raise HTTPException(422, dict(missing=result.missing, max_topics=40))
    return result


@router.get(root + "/pyq")
def history(
    c: Course,
    s: DB,
    decay: float = Query(0.8, ge=0, le=1),
    threshold: float = Query(0.65, gt=0, le=1),
) -> pyq.History:
    return pyq.analyze(
        [d for d in resources(s, c) if d.kind == "exam"],
        [t.name for t in topics(s, c)],
        decay=decay,
        threshold=threshold,
    )


class Assessment(BaseModel):
    student: Name
    topic: Name
    correct: bool
    diagnostic: bool = True
    parameters: mastery.Parameters | None = None


@router.post(root + "/assessments")
def assess(c: Course, s: DB, body: Assessment) -> mastery.Estimate:
    topic = s.scalar(select(db.Topic).filter_by(course_id=c, name=body.topic))
    if not topic:
        raise HTTPException(404, "Unknown topic")
    return mastery.record(
        s, body.student, topic.id, body.correct, body.diagnostic, body.parameters
    )


class Observation(BaseModel):
    correct: bool
    diagnostic: bool
    snapshot: mastery.Estimate


class Profile(BaseModel):
    topics: dict[str, mastery.Estimate]
    history: list[Observation]


@router.get(root + "/mastery")
def profile(c: Course, s: DB, student: Name) -> Profile:
    names = {t.id: t.name for t in topics(s, c)}
    attempts = s.scalars(
        select(db.Attempt)
        .where(db.Attempt.student == student, db.Attempt.topic_id.in_(names.keys()))
        .order_by(db.Attempt.id)
    )
    return Profile(
        topics={names[m.topic_id]: mastery.estimate(m) for m in scores(s, c, student)},
        history=[Observation.model_validate(a, from_attributes=True) for a in attempts],
    )


@router.post(root + "/optimize")
def optimize(c: Course, s: DB, body: recovery.Create) -> recovery.Change:
    saved = {t.name: set(t.requires) for t in topics(s, c)}
    for t in body.topics:
        if t.name in saved and not saved[t.name].issubset(t.requires):
            raise HTTPException(422, "Include saved prerequisites")
    return recovery.create(s, c, body)


def find_plan(s: Session, plan_id: int) -> db.StudyPlan:
    plan = s.get(db.StudyPlan, plan_id)
    if not plan:
        raise HTTPException(404, "Unknown plan")
    return plan


@router.post("/plans/{plan_id}/recover")
def recover(plan_id: int, s: DB, body: recovery.Report) -> recovery.Change:
    return recovery.revise(s, find_plan(s, plan_id), body)


@router.get("/plans/{plan_id}/revisions")
def revisions(plan_id: int, s: DB) -> list[recovery.Change]:
    find_plan(s, plan_id)
    return [
        recovery.Change(**r.change)
        for r in s.scalars(
            select(db.Revision).filter_by(plan_id=plan_id).order_by(db.Revision.id)
        )
    ]
