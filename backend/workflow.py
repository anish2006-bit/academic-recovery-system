import re
from typing import Literal, TypedDict
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session
from . import db, routes, recovery, mastery, tutor, semantic, providers
from .planner import Name

Intent = Literal["review", "tutor", "quiz", "assess", "plan", "recover"]


class Action(BaseModel):
    lesson: tutor.Lesson
    intent: Intent | None = None
    assessment: routes.Assessment | None = None
    plan: recovery.Create | None = None
    report: recovery.Report | None = None
    plan_id: int | None = None
    max_steps: int = Field(5, ge=1, le=6)

    @model_validator(mode="after")
    def validate_action(self):
        for action, body in (
            ("assess", self.assessment),
            ("plan", self.plan),
            ("recover", self.report),
        ):
            if (self.intent == action) != (body is not None):
                raise ValueError("Use an explicit action with its matching payload")
        if (self.report is None) != (self.plan_id is None):
            raise ValueError("Supply plan_id with a report")
        if self.assessment and (
            self.assessment.student != self.lesson.student
            or self.assessment.topic != self.lesson.topic
        ):
            raise ValueError("Assessment identity mismatch")
        if self.plan and self.plan.student != self.lesson.student:
            raise ValueError("Student mismatch")
        return self


class Outcome(BaseModel):
    intent: Intent
    status: Literal["done", "limit", "unavailable"] = "done"
    engine: str = "python"
    log: list[str] = Field(default_factory=list)
    path: list[str] = Field(default_factory=list)
    review: list[str] = Field(default_factory=list)
    estimate: mastery.Estimate | None = None
    teaching: tutor.Teaching | None = None
    change: recovery.Change | None = None


class State(TypedDict):
    steps: int
    next_node: str


def lesson_result(s: Session, c: int, lesson: tutor.Lesson) -> tutor.Teaching:
    topic = lesson.concepts[lesson.step] if lesson.concepts else lesson.topic
    ids = {t.id: t.name for t in routes.topics(s, c)}
    level = next(
        (
            m.knowledge
            for m in routes.scores(s, c, lesson.student)
            if ids[m.topic_id] == topic
        ),
        None,
    )
    engine = semantic.configured(lesson.mode != "bm25", lesson.rerank)
    return tutor.teach(
        lesson, routes.resources(s, c), engine, providers.select_provider(), level
    )


def infer(text: str) -> Intent:
    if re.search(r"\b(quiz|test me|practice)\b", text, re.I):
        return "quiz"
    if re.search(r"\b(review|revise|prerequisites)\b", text, re.I):
        return "review"
    return "tutor"


def run(s: Session, c: int, action: Action, *, native: bool = True) -> Outcome:
    lesson = action.lesson
    intent = action.intent or infer(lesson.text)
    result = Outcome(intent=intent)

    def inspect() -> str:
        rows = routes.topics(s, c)
        target = [lesson.topic] if any(t.name == lesson.topic for t in rows) else None
        result.path = routes.get_graph(c, s, lesson.student, target).path
        levels = {m.topic_id: m.knowledge for m in routes.scores(s, c, lesson.student)}
        result.review = [
            t.name
            for t in sorted(rows, key=lambda t: levels.get(t.id, 0))
            if levels.get(t.id, 0) < 0.8
        ]
        return "end" if intent in ("review", "assess") else intent

    def assess() -> str:
        result.estimate = routes.assess(c, s, action.assessment)
        return "inspect"

    def plan() -> str:
        result.change = routes.optimize(c, s, action.plan)
        return "end"

    def recover() -> str:
        stored = routes.find_plan(s, action.plan_id)
        if stored.course_id != c or stored.student != lesson.student:
            raise ValueError("Plan identity mismatch")
        result.change = recovery.revise(s, stored, action.report)
        return "end"

    def teach() -> str:
        request = (
            lesson.model_copy(update=dict(task=tutor.Mode.diagnostic))
            if intent == "quiz"
            else lesson
        )
        try:
            result.teaching = lesson_result(s, c, request)
        except RuntimeError:
            result.status = "unavailable"
        return "end"

    def route() -> str:
        return intent if intent in ("assess", "recover") else "inspect"

    tools = {
        "route": route,
        "inspect": inspect,
        "quiz": teach,
        "tutor": teach,
        "assess": assess,
        "plan": plan,
        "recover": recover,
    }

    def step(state: State) -> State:
        node = state["next_node"]
        if state["steps"] >= action.max_steps:
            result.status = "limit"
            return State(steps=state["steps"], next_node="end")
        result.log.append(node)
        return State(steps=state["steps"] + 1, next_node=tools[node]())

    initial = State(steps=0, next_node="route")
    try:
        from langgraph.graph import StateGraph, START, END
        from langsmith import tracing_context
    except ImportError:
        native = False
    # The same transitions run on both engines. Limit exits roll back writes.
    with s.begin_nested() as transaction:
        if native:
            result.engine = "langgraph"
            with tracing_context(enabled=False):
                graph = StateGraph(State)
                for name in tools:
                    graph.add_node(name, step)
                graph.add_edge(START, "route")
                for name in tools:
                    graph.add_conditional_edges(
                        name,
                        lambda state: state["next_node"],
                        {**{n: n for n in tools}, "end": END},
                    )
                graph.compile().invoke(
                    initial, {"recursion_limit": action.max_steps + 3}
                )
        else:
            state = initial
            while state["next_node"] != "end":
                state = step(state)
        if result.status == "limit":
            transaction.rollback()
            result.estimate = None
            result.change = None
    return result
