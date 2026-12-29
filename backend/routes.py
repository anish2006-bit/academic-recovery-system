from . import semantic, comparison, reprocess
from typing import Annotated, Literal
from pydantic import AwareDatetime, Field
from sqlalchemy import delete
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import db, documents, graph, mastery, pyq, recovery, retrieval
from .planner import Name
from .pdf import PDF_BODY, Incoming, extract_pages

router = APIRouter(prefix="/api")
DB = Annotated[Session, Depends(db.session)]


class Goals(BaseModel):
    exam_at: AwareDatetime | None = None
    daily_minutes: int | None = Field(None, ge=0, le=1440)


class CoursePatch(Goals):
    name: Name | None = None


class CourseInput(Goals):
    name: Name


class CourseView(CourseInput):
    id: int


def course_view(s: Session, row: db.Course, changes: Goals | None = None) -> CourseView:
    settings = s.scalar(select(db.CourseSettings).filter_by(course_id=row.id))
    if changes and changes.model_fields_set & {"exam_at", "daily_minutes"}:
        if not settings:
            settings = db.CourseSettings(course_id=row.id)
            s.add(settings)
        if "exam_at" in changes.model_fields_set:
            settings.exam_at = changes.exam_at.isoformat() if changes.exam_at else None
        if "daily_minutes" in changes.model_fields_set:
            settings.daily_minutes = changes.daily_minutes
    return CourseView(
        id=row.id,
        name=row.name,
        exam_at=settings.exam_at if settings else None,
        daily_minutes=settings.daily_minutes if settings else None,
    )


@router.post("/courses")
def create_course(body: CourseInput, s: DB) -> CourseView:
    row = db.Course(name=body.name)
    s.add(row)
    s.flush()
    s.add(db.Ownership(course_id=row.id, account_id=s.info["account_id"]))
    return course_view(s, row, body)


@router.get("/courses")
def courses(s: DB) -> list[CourseView]:
    return [
        course_view(s, c)
        for c in s.scalars(
            select(db.Course)
            .join(db.Ownership)
            .where(db.Ownership.account_id == s.info["account_id"])
            .order_by(db.Course.id)
        )
    ]


def course_id(course: int, s: DB) -> int:
    if not s.scalar(
        select(db.Ownership.id).filter_by(
            course_id=course, account_id=s.info["account_id"]
        )
    ):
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
    duplicate: bool = False
    ocr_pages: list[int] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    transcript: bool = False


def view(d: db.Document, duplicate: bool = False) -> DocumentView:
    return DocumentView(
        id=d.id,
        duplicate=duplicate,
        transcript=bool(d.chunks and d.chunks[0].get("transcript")),
        source=d.source,
        kind=d.kind,
        year=d.year,
        pages=len(d.pages),
        empty_pages=[i for i, t in enumerate(d.pages, 1) if not t.strip()],
        chunks=len(d.chunks),
    )


@router.post(root + "/documents", openapi_extra=PDF_BODY)
def upload(
    c: Course,
    s: DB,
    source: Name,
    pdf: Incoming,
    kind: documents.Kind | None = None,
    year: int | None = Query(None, ge=1000, le=9999),
    size: int = Query(200, ge=1, le=1000),
    overlap: int = Query(30, ge=0),
    ocr: bool = True,
) -> DocumentView:
    if overlap >= size:
        raise HTTPException(422, "Chunk overlap must be smaller than the chunk size.")
    if size - overlap < max(1, size // 10):
        raise HTTPException(
            422, "Require a chunk stride of at least 10%. Reduce overlap."
        )
    existing = documents.find_duplicate(s, c, pdf.digest)
    if existing and (not ocr or all(text.strip() for text in existing.pages)):
        return view(existing, duplicate=True)
    pages = extract_pages(pdf, ocr=ocr, kind=kind)
    if not any(page.text.strip() for page in pages):
        if not ocr:
            raise HTTPException(
                422, "No selectable text. Enable local Windows OCR for scanned pages."
            )
        if pdf.warnings:
            raise HTTPException(422, "No readable text. " + pdf.warnings[0])
        raise HTTPException(
            422,
            "No readable text after extraction and local OCR. Check for blank pages or use a clearer original PDF.",
        )
    pdf.report("Indexing text")
    doc = documents.ingest(
        s, c, source, pdf.digest, [p.text for p in pages], size, overlap, kind, year
    )
    result = view(doc, duplicate=existing is not None)
    result.ocr_pages = [
        i for i in pdf.ocr_pages if doc.pages[i - 1] == pages[i - 1].text
    ]
    result.warnings = pdf.warnings
    return result


def resources(s: Session, c: int) -> list[db.Document]:
    docs = list(
        s.scalars(select(db.Document).filter_by(course_id=c).order_by(db.Document.id))
    )
    return reprocess.effective(s, docs)


@router.get(root + "/documents")
def documents_list(c: Course, s: DB) -> list[DocumentView]:
    return [view(d) for d in resources(s, c)]


@router.get(root + "/search")
def search(
    c: Course, s: DB, q: Name, k: int = Query(5, ge=1, le=50), hybrid: bool = False
) -> list[retrieval.Hit]:
    if hybrid:
        try:
            engine = semantic.configured(True, False)
        except RuntimeError as exc:
            raise HTTPException(
                503, "Local embedding model or runtime unavailable"
            ) from exc
        return engine.search(
            resources(s, c), semantic.Query(text=q, mode="hybrid", k=k)
        )
    engine = retrieval.Search()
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
    result = graph.analyze(
        [graph.Node.model_validate(t, from_attributes=True) for t in rows],
        {t.name for t in rows if t.id in known},
        target,
    )
    names = {row.id: row.name for row in rows}
    for edge in s.scalars(
        select(db.Reason).where(db.Reason.topic_id.in_(names.keys()))
    ):
        result.reasons.setdefault(names[edge.topic_id], {})[
            names[edge.parent_id]
        ] = edge.note
    return result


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
    by_id = {t.id: t for t in topics(s, c)}
    for edge in s.scalars(
        select(db.Reason).where(db.Reason.topic_id.in_(by_id.keys()))
    ):
        if by_id[edge.parent_id].name not in by_id[edge.topic_id].requires:
            s.delete(edge)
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
    years: list[int] | None = Query(None),
    pattern: Literal["standard", "parenthesized", "numbered"] = "standard",
) -> pyq.History:
    from .rag import course_scoped_documents
    return pyq.analyze(
        [
            d
            for d in course_scoped_documents(resources(s, c))
            if d.kind == "exam" and (years is None or pyq.infer_year(d) in years)
        ],
        [t.name for t in topics(s, c)],
        pattern=pyq.PATTERNS[pattern],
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
    bkt_calibrated: bool = False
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


def validate_requirements(c: int, s: Session, body: recovery.Create) -> None:
    saved = {t.name: set(t.requires) for t in topics(s, c)}
    for t in body.topics:
        if t.name in saved and not saved[t.name].issubset(t.requires):
            raise HTTPException(422, "Include saved prerequisites")


@router.post(root + "/optimize")
def optimize(c: Course, s: DB, body: recovery.Create) -> recovery.Change:
    validate_requirements(c, s, body)
    return recovery.create(s, c, body)


@router.post(root + "/compare")
def compare_plans(
    c: Course,
    s: DB,
    body: recovery.Create,
    lost_minutes: int | None = Query(None, ge=0),
) -> dict[str, comparison.Comparison]:
    validate_requirements(c, s, body)
    window = body.model_copy(deep=True)
    recovery.refresh(s, c, window)
    return comparison.compare(window, lost_minutes)


@router.get("/students")
def students(s: DB) -> list[str]:
    owned = select(db.Ownership.course_id).filter_by(account_id=s.info["account_id"])
    ids = (
        select(db.StudyPlan.student)
        .where(db.StudyPlan.course_id.in_(owned))
        .union(
            select(db.Attempt.student)
            .join(db.Topic)
            .where(db.Topic.course_id.in_(owned)),
            select(db.Mastery.student)
            .join(db.Topic)
            .where(db.Topic.course_id.in_(owned)),
        )
        .subquery()
    )
    return list(s.scalars(select(ids.c.student).order_by(ids.c.student)))


def find_plan(s: Session, plan_id: int) -> db.StudyPlan:
    plan = s.get(db.StudyPlan, plan_id)
    if not plan:
        raise HTTPException(404, "Unknown plan")
    return plan


@router.post("/plans/{plan_id}/recover")
def recover(plan_id: int, s: DB, body: recovery.Report) -> recovery.Change:
    plan = find_plan(s, plan_id)
    course_id(plan.course_id, s)
    return recovery.revise(s, plan, body)


@router.get("/plans/{plan_id}/revisions")
def revisions(plan_id: int, s: DB) -> list[recovery.Change]:
    course_id(find_plan(s, plan_id).course_id, s)
    return [
        recovery.Change(**r.change)
        for r in s.scalars(
            select(db.Revision).filter_by(plan_id=plan_id).order_by(db.Revision.id)
        )
    ]


@router.patch(root)
def patch_course(c: Course, s: DB, body: CoursePatch) -> CourseView:
    row = s.get(db.Course, c)
    if "name" in body.model_fields_set:
        if not body.name:
            raise HTTPException(422, "Name cannot be null")
        row.name = body.name
    return course_view(s, row, body)


@router.delete(root, status_code=204)
def delete_course(c: Course, s: DB) -> None:
    topic_ids = select(db.Topic.id).filter_by(course_id=c)
    plan_ids = select(db.StudyPlan.id).filter_by(course_id=c)
    for table in (db.StudySession, db.Revision):
        s.execute(delete(table).where(table.plan_id.in_(plan_ids)))
    question_ids = select(db.Diagnostic.id).where(db.Diagnostic.topic_id.in_(topic_ids))
    s.execute(delete(db.Response).where(db.Response.question_id.in_(question_ids)))
    for table in (db.Reason, db.Diagnostic, db.Attempt, db.Mastery):
        s.execute(delete(table).where(table.topic_id.in_(topic_ids)))
    for table in (db.StudyPlan, db.Document, db.Topic, db.CourseSettings):
        s.execute(delete(table).filter_by(course_id=c))
    s.execute(delete(db.Ownership).filter_by(course_id=c))
    s.delete(s.get(db.Course, c))


class SavedPlan(BaseModel):
    plan_id: int
    student: str
    algorithm: str
    status: str
    latest: recovery.Change


@router.get(root + "/plans")
def saved_plans(c: Course, s: DB, student: Name) -> list[SavedPlan]:
    latest = (
        select(db.Revision.id)
        .where(db.Revision.plan_id == db.StudyPlan.id)
        .order_by(db.Revision.id.desc())
        .limit(1)
        .correlate(db.StudyPlan)
        .scalar_subquery()
    )
    rows = s.execute(
        select(db.StudyPlan, db.Revision)
        .join(db.Revision, db.Revision.id == latest)
        .where(db.StudyPlan.course_id == c, db.StudyPlan.student == student)
        .order_by(db.StudyPlan.id.desc())
    )
    result = []
    for plan, revision in rows:
        change = recovery.Change(**revision.change)
        status = (
            "active"
            if change.after
            else "incomplete" if change.allocation.deferred else "completed"
        )
        result.append(
            SavedPlan(
                plan_id=plan.id,
                student=student,
                algorithm=plan.settings["algorithm"],
                status=status,
                latest=change,
            )
        )
    return result


class DocumentPatch(BaseModel):
    kind: documents.Kind | None = None
    year: int | None = Field(None, ge=1000, le=9999)


class Chunk(BaseModel):
    transcript: bool = False
    start_seconds: float | None = None
    end_seconds: float | None = None
    video_id: str | None = None
    start: int
    text: str


class StoredPage(BaseModel):
    page: int
    text: str
    chunks: list[Chunk]


def owned_document(c: Course, s: DB, document_id: int) -> db.Document:
    row = s.scalar(select(db.Document).filter_by(course_id=c, id=document_id))
    if not row:
        raise HTTPException(404, "Unknown document")
    return row


Stored = Annotated[db.Document, Depends(owned_document)]
document_path = root + "/documents/{document_id}"


@router.patch(document_path)
def edit_document(doc: Stored, body: DocumentPatch) -> DocumentView:
    if "kind" in body.model_fields_set:
        if not body.kind:
            raise HTTPException(422, "Kind cannot be null")
        doc.kind = body.kind
    if "year" in body.model_fields_set:
        doc.year = body.year
    return view(doc)


@router.delete(document_path, status_code=204)
def remove_document(doc: Stored, s: DB) -> None:
    s.delete(doc)


@router.get(document_path + "/pages")
def stored_pages(doc: Stored, s: DB) -> list[StoredPage]:
    doc = reprocess.effective(s, [doc])[0]
    pages = [
        StoredPage(page=i, text=text, chunks=[]) for i, text in enumerate(doc.pages, 1)
    ]
    for row in doc.chunks:
        pages[row["page"] - 1].chunks.append(Chunk(**row))
    return pages


class TopicPatch(BaseModel):
    name: Name | None = None
    requires: list[Name] | None = Field(None, max_length=40)
    reasons: dict[Name, Annotated[str, Field(min_length=1, max_length=500)]] | None = (
        None
    )


def find_topic(s: Session, c: int, topic: str) -> db.Topic:
    row = s.scalar(select(db.Topic).filter_by(course_id=c, name=topic))
    if not row:
        raise HTTPException(404, "Unknown topic")
    return row


def rename_in_plans(s: Session, c: int, old: str, new: str) -> None:
    from sqlalchemy import update

    for plan in s.scalars(select(db.StudyPlan).filter_by(course_id=c)):
        window = recovery.Create(**plan.settings)
        names = {t.name for t in window.topics}
        if old not in names:
            continue
        if new in names:
            raise HTTPException(409, "Name already used in a saved plan")
        for t in window.topics:
            if t.name == old:
                t.name = new
            t.requires = [new if p == old else p for p in t.requires]
        plan.settings = window.model_dump()
        s.execute(
            update(db.StudySession)
            .where(db.StudySession.plan_id == plan.id, db.StudySession.topic == old)
            .values(topic=new)
        )


@router.patch(root + "/graph/{topic:path}")
def patch_topic(c: Course, s: DB, topic: str, body: TopicPatch) -> graph.Graph:
    row = find_topic(s, c, topic)
    if body.name and body.name != topic:
        if any(t.name == body.name for t in topics(s, c)):
            raise HTTPException(409, "Topic name already used")
        rename_in_plans(s, c, topic, body.name)
        for child in topics(s, c):
            if topic in child.requires:
                child.requires = [
                    body.name if p == topic else p for p in child.requires
                ]
        row.name = body.name
    if body.requires is not None:
        row.requires = body.requires
    if body.reasons is not None:
        if not set(body.reasons).issubset(row.requires):
            raise HTTPException(422, "Give reasons only for current prerequisites")
        s.execute(delete(db.Reason).filter_by(topic_id=row.id))
        for parent, note in body.reasons.items():
            s.add(
                db.Reason(
                    topic_id=row.id, parent_id=find_topic(s, c, parent).id, note=note
                )
            )
    return update_graph(c, s, [graph.Node(name=row.name, requires=row.requires)])


@router.delete(root + "/graph/{topic:path}", status_code=204)
def remove_topic(c: Course, s: DB, topic: str) -> None:
    row = find_topic(s, c, topic)
    if any(topic in t.requires for t in topics(s, c)):
        raise HTTPException(409, "Remove dependent edges first")
    for table in (db.Mastery, db.Attempt, db.Diagnostic):
        if s.scalar(select(table.id).filter_by(topic_id=row.id).limit(1)):
            raise HTTPException(409, "Topic has assessment records")
    if any(
        any(t["name"] == topic for t in plan.settings["topics"])
        for plan in s.scalars(select(db.StudyPlan).filter_by(course_id=c))
    ):
        raise HTTPException(409, "Topic belongs to a saved plan")
    s.execute(delete(db.Reason).filter_by(topic_id=row.id))
    s.delete(row)
