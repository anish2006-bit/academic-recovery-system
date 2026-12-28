from typing import Annotated
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from .db import Mastery, Attempt

Probability = Annotated[float, Field(gt=0, lt=1)]


class Parameters(BaseModel):
    initial: Probability = 0.2
    learn: float = Field(0.1, ge=0, le=1)
    guess: Probability = 0.2
    slip: Probability = 0.1
    alpha: float = Field(1, gt=0, le=10000)
    beta: float = Field(1, gt=0, le=10000)


class Estimate(BaseModel):
    topic_id: int
    correct: int
    incorrect: int
    beta_mean: float
    beta_sd: float
    bkt: float
    weak: bool


def estimate(row: Mastery) -> Estimate:
    p = Parameters(**row.parameters)
    a, b = p.alpha + row.correct, p.beta + row.incorrect
    mean = a / (a + b)
    return Estimate(
        topic_id=row.topic_id,
        correct=row.correct,
        incorrect=row.incorrect,
        beta_mean=mean,
        beta_sd=(mean * (1 - mean) / (a + b + 1)) ** 0.5,
        bkt=row.knowledge,
        weak=row.knowledge < 0.8,
    )


def record(
    db: Session,
    student: str,
    topic_id: int,
    correct: bool,
    diagnostic: bool = True,
    parameters: Parameters | None = None,
) -> Estimate:
    key = dict(student=student, topic_id=topic_id)
    row = db.scalar(select(Mastery).filter_by(**key).with_for_update())
    if row is None:
        p = parameters or Parameters()
        row = Mastery(
            **key,
            parameters=p.model_dump(),
            correct=0,
            incorrect=0,
            knowledge=p.initial
        )
        db.add(row)
    elif parameters and row.parameters != parameters.model_dump():
        raise ValueError("Parameters fixed by first attempt")
    p = Parameters(**row.parameters)
    yes = row.knowledge * ((1 - p.slip) if correct else p.slip)
    no = (1 - row.knowledge) * (p.guess if correct else 1 - p.guess)
    posterior = yes / (yes + no)
    row.knowledge = posterior + (1 - posterior) * p.learn
    row.correct += int(correct)
    row.incorrect += int(not correct)
    result = estimate(row)
    db.add(
        Attempt(
            **key, correct=correct, diagnostic=diagnostic, snapshot=result.model_dump()
        )
    )
    db.flush()
    return result
