from collections import Counter
from typing import Literal
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from .db import StudyPlan, StudySession, Revision, Topic, Mastery
from .optimization import Window, Allocation, Slot, allocate
from .planner import Name


class Create(Window):
    student: Name


class Report(BaseModel):
    session_id: int
    status: Literal["completed", "missed"]
    elapsed: int | None = Field(None, ge=0, le=1440)


class Entry(Slot):
    id: int
    status: str


class Change(BaseModel):
    plan_id: int
    elapsed: int
    remaining: int
    before: list[Entry]
    after: list[Entry]
    completed: list[Entry]
    event: Report | None
    allocation: Allocation


def refresh(db: Session, course: int, w: Create) -> None:
    estimates = dict(
        db.execute(
            select(Topic.name, Mastery.knowledge)
            .join(Mastery)
            .where(Topic.course_id == course, Mastery.student == w.student)
        ).all()
    )
    for t in w.topics:
        if t.name in estimates:
            t.mastery = estimates[t.name]


def create(db: Session, course: int, w: Create) -> Change:
    plan = StudyPlan(
        course_id=course, student=w.student, settings=w.model_dump(), elapsed=0
    )
    db.add(plan)
    db.flush()
    return revise(db, plan, None)


def revise(db: Session, plan: StudyPlan, event: Report | None) -> Change:
    w = Create(**plan.settings)
    refresh(db, plan.course_id, w)
    rows = list(
        db.scalars(
            select(StudySession).filter_by(plan_id=plan.id).order_by(StudySession.id)
        )
    )
    pending = [s for s in rows if s.status == "pending"]
    before = [Entry.model_validate(s, from_attributes=True) for s in pending]
    previous = None
    if event:
        if not pending or pending[0].id != event.session_id:
            raise ValueError("Report the next pending session once")
        current = pending.pop(0)
        end = current.start + current.minutes
        elapsed = end if event.elapsed is None else event.elapsed
        if not end <= elapsed <= w.available_minutes:
            raise ValueError(
                "Elapsed must cover the reported session and fit the window"
            )
        plan.elapsed = elapsed
        current.status = event.status
        previous = {s.topic: s.minutes for s in pending}
        for s in pending:
            s.status = "superseded"
    completed = [
        Entry.model_validate(s, from_attributes=True)
        for s in rows
        if s.status == "completed"
    ]
    done = Counter()
    for s in completed:
        done[s.topic] += s.minutes
    offset = min(
        w.available_minutes,
        plan.elapsed
        + (w.break_minutes if event and event.status == "completed" else 0),
    )
    allocation = allocate(w, offset, done, previous)
    new = [
        StudySession(plan_id=plan.id, status="pending", **slot.model_dump())
        for slot in allocation.sessions
    ]
    db.add_all(new)
    db.flush()
    change = Change(
        plan_id=plan.id,
        elapsed=plan.elapsed,
        remaining=w.available_minutes - plan.elapsed,
        before=before,
        after=[Entry.model_validate(s, from_attributes=True) for s in new],
        completed=completed,
        event=event,
        allocation=allocation,
    )
    db.add(Revision(plan_id=plan.id, change=change.model_dump()))
    return change
