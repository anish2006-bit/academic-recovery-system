from enum import Enum
import re
from pydantic import BaseModel, Field, model_validator
from .planner import Name
from .rag import Ask, Answer, context, answer
from .providers import Item, Provider
from .semantic import Engine
from .db import Document


class Mode(str, Enum):
    beginner = "beginner"
    detailed = "detailed"
    derivation = "derivation"
    numerical = "numerical"
    formulas = "formulas"
    summary = "summary"
    flashcards = "flashcards"
    practice = "practice"
    diagnostic = "diagnostic"
    mistake = "mistake"
    doubt = "doubt"
    concepts = "concepts"


TASKS = {
    Mode.beginner: "Explain in everyday language and define new terms.",
    Mode.detailed: "Explain assumptions and connections in depth.",
    Mode.derivation: "Derive step by step and justify each mathematical transformation.",
    Mode.numerical: "Work a numerical example from the evidence with units and checks.",
    Mode.formulas: "List equations, variables and conditions of use.",
    Mode.summary: "Summarize the central ideas.",
    Mode.flashcards: "Create short recall cards. Put the reverse in answer.",
    Mode.practice: "Give practice problems with worked answers in answer.",
    Mode.diagnostic: "Test one misconception per question. Include the solution in answer.",
    Mode.mistake: "Compare the student's attempt in the question with evidence and explain the first error.",
    Mode.doubt: "Resolve the precise doubt using the evidence.",
    Mode.concepts: "Teach one concept with a comprehension check.",
}
EXTRACTIVE_SKIP = {
    "about",
    "after",
    "again",
    "being",
    "between",
    "could",
    "down",
    "first",
    "given",
    "have",
    "into",
    "other",
    "should",
    "their",
    "there",
    "these",
    "those",
    "through",
    "under",
    "using",
    "where",
    "which",
    "while",
    "write",
}
EXTRACTIVE_MATH = re.compile(r"[=^ˆλμσπΩ∑∫√→×±≤≥]")


class Lesson(Ask):
    student: Name
    topic: Name
    task: Mode = Mode.doubt
    concepts: list[Name] = Field(default_factory=list, max_length=20)
    step: int = Field(0, ge=0)
    wait: bool = False

    @model_validator(mode="after")
    def valid_step(self):
        if self.step >= max(1, len(self.concepts)):
            raise ValueError("Unknown lesson step")
        return self


class Teaching(BaseModel):
    topic: str
    difficulty: str
    mastery: float | None
    response: Answer
    next_step: int | None


def teach(
    lesson: Lesson,
    docs: list[Document],
    engine: Engine,
    provider: Provider | None,
    knowledge: float | None,
) -> Teaching:
    topic = lesson.concepts[lesson.step] if lesson.concepts else lesson.topic
    difficulty = (
        "foundation"
        if knowledge is None or knowledge < 0.45
        else "intermediate" if knowledge < 0.8 else "advanced"
    )
    query = lesson.model_copy(update={"text": topic + " " + lesson.text})
    hits = context(engine, docs, query)
    instruction = TASKS[lesson.task] + f" Difficulty: {difficulty}."
    if lesson.wait:
        instruction += " Cover only the current concept and stop."
    paired = lesson.task in {Mode.practice, Mode.diagnostic, Mode.flashcards}
    if paired:
        instruction += " Each prompt must be unique with a nonempty separate answer. Do not reveal the answer in the prompt."
    result = answer(query, hits, provider, instruction, paired=paired)
    if result.status == "extractive" and paired:
        for i, hit in enumerate(hits[:5], 1):
            sentences = re.split(r"(?<=[.!?])\s+|\n+", hit.text)
            candidate = None
            for sentence in sentences:
                sentence = sentence.strip()
                if 400 < len(sentence) <= 500:
                    sentence = sentence[:401].rsplit(" ", 1)[0]
                if not 8 <= len(sentence) <= 400 or EXTRACTIVE_MATH.search(sentence):
                    continue
                words = [
                    word
                    for word in re.finditer(r"\b[A-Za-z]{5,}\b", sentence)
                    if word[0].casefold() not in EXTRACTIVE_SKIP
                ]
                if len(words) >= 2:
                    candidate = (sentence, words)
                    break
            if candidate is None:
                continue
            sentence, words = candidate
            word = sorted(words, key=lambda m: len(m[0]))[
                {"foundation": 0, "intermediate": len(words) // 2, "advanced": -1}[
                    difficulty
                ]
            ]
            clue = word[0][0] + "…" if difficulty == "foundation" else "____"
            result.items.append(
                Item(
                    content="Complete the passage: "
                    + sentence[: word.start()]
                    + clue
                    + sentence[word.end() :],
                    answer=word[0],
                    quotes=[sentence],
                    sources=[i],
                )
            )
    next_step = (
        lesson.step + 1
        if lesson.wait and lesson.step + 1 < len(lesson.concepts)
        else None
    )
    return Teaching(
        topic=topic,
        difficulty=difficulty,
        mastery=knowledge,
        response=result,
        next_step=next_step,
    )
