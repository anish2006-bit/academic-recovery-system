from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from . import db, mastery
from .planner import Name
from .routes import Course, DB, root

router = APIRouter(prefix="/api")


class Question(BaseModel):
    topic: Name
    text: str = Field(min_length=1, max_length=3000, pattern=r"\S")
    choices: list[str] = Field(min_length=2, max_length=10)


class NewQuestion(Question):
    correct_index: int = Field(ge=0)
    rubric: str | None = Field(None, max_length=2000)

    @model_validator(mode="after")
    def check_choices(self):
        cleaned = [c.strip().casefold() for c in self.choices]
        if (
            self.correct_index >= len(cleaned)
            or any(not c or len(c) > 1000 for c in cleaned)
            or len(set(cleaned)) != len(cleaned)
        ):
            raise ValueError(
                "Provide distinct nonempty choices and a valid answer index"
            )
        return self


class StoredQuestion(Question):
    id: int


class Submission(BaseModel):
    student: Name
    choice: int = Field(ge=0)


class Grade(BaseModel):
    correct: bool
    rubric: str | None
    mastery: mastery.Estimate


@router.post(root + "/diagnostics")
def add_question(c: Course, s: DB, body: NewQuestion) -> StoredQuestion:
    topic = s.scalar(select(db.Topic).filter_by(course_id=c, name=body.topic))
    if not topic:
        raise HTTPException(404, "Unknown topic")
    item = db.Diagnostic(topic_id=topic.id, **body.model_dump(exclude={"topic"}))
    s.add(item)
    s.flush()
    return StoredQuestion(
        id=item.id, **body.model_dump(include={"topic", "text", "choices"})
    )


@router.get(root + "/diagnostics")
def questions(c: Course, s: DB, topic: Name | None = None) -> list[StoredQuestion]:
    stmt = (
        select(db.Diagnostic, db.Topic.name)
        .join(db.Topic)
        .where(db.Topic.course_id == c)
    )
    if topic:
        stmt = stmt.where(db.Topic.name == topic)
    return [
        StoredQuestion(id=row.id, topic=name, text=row.text, choices=row.choices)
        for row, name in s.execute(stmt.order_by(db.Diagnostic.id))
    ]


@router.post(root + "/diagnostics/{question_id}/grade")
def grade(c: Course, s: DB, question_id: int, body: Submission) -> Grade:
    item = s.scalar(
        select(db.Diagnostic)
        .join(db.Topic)
        .where(db.Topic.course_id == c, db.Diagnostic.id == question_id)
    )
    if not item:
        raise HTTPException(404, "Unknown question")
    if body.choice >= len(item.choices):
        raise HTTPException(422, "Choice out of range")
    correct = body.choice == item.correct_index
    result = mastery.record(s, body.student, item.topic_id, correct)
    s.add(
        db.Response(
            question_id=item.id,
            student=body.student,
            choice=body.choice,
            correct=correct,
        )
    )
    return Grade(correct=correct, rubric=item.rubric, mastery=result)
