"""Public-only tutoring. No database handles, retrieved text or profile fields."""

import json
import os
from pydantic import BaseModel, ConfigDict, Field
from . import providers, rag, tutor
from .retrieval import Hit


class PublicPrompt(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=False)
    question: str = Field(min_length=1, max_length=500, pattern=r"\S")
    public_passage: str = Field(min_length=8, max_length=1600, pattern=r"\S")
    task: tutor.Mode = tutor.Mode.beginner
    consent_public_gemini: bool = Field(False, strict=True)


class PublicResult(BaseModel):
    status: str
    items: list[providers.Item] = Field(default_factory=list)
    excerpt: str
    tokens: int | None = None


def generate(body: PublicPrompt) -> PublicResult:
    text = body.public_passage
    fallback = PublicResult(status="offline", excerpt=text)
    paired = body.task in {
        tutor.Mode.practice,
        tutor.Mode.flashcards,
        tutor.Mode.diagnostic,
    }
    if paired:
        from .db import Document
        from .semantic import Engine

        doc = Document(
            id=1, source="Public passage", chunks=[dict(text=text, page=1, start=0)]
        )
        lesson = tutor.Lesson(
            student="offline", topic="review", text=text[:300], task=body.task
        )
        fallback.items = tutor.teach(lesson, [doc], Engine(), None, None).response.items
    if not body.consent_public_gemini:
        return fallback
    provider = providers.select_provider()
    if (
        not isinstance(provider, providers.Remote)
        or provider.name != "gemini"
        or provider.model != "gemini-3.1-flash-lite"
        or os.getenv("GEMINI_FREE_TIER_CONFIRMED") != "1"
    ):
        fallback.status = "unavailable"
        return fallback
    if rag.INJECTION.search(text + " " + body.question):
        fallback.status = "insufficient"
        return fallback
    instruction = (
        rag.RULES
        + " "
        + tutor.TASKS[body.task]
        + " Return at most three items. Use sources [1] and quotes with a verbatim passage excerpt."
    )
    if paired:
        instruction += " Provide a distinct nonempty answer for each question."
    try:
        output = provider.generate(
            instruction,
            json.dumps(
                {"question": body.question, "evidence": [{"id": 1, "text": text}]},
                ensure_ascii=False,
            ),
            private=False,
        )
    except providers.Failure as exc:
        fallback.status = str(exc)
        return fallback
    items = output.generation.items
    fallback.tokens = output.tokens
    source = Hit(
        document_id=1, page=1, start=0, text=text, source="Public passage", score=1
    )
    if not items:
        fallback.status = "insufficient"
    elif (
        len(items) > 3
        or len({rag.normalized(i.content) for i in items}) != len(items)
        or not all(rag.supported(i, [source], paired) for i in items)
    ):
        fallback.status = "invalid_response"
    else:
        return PublicResult(
            status="generated", items=items, excerpt=text, tokens=output.tokens
        )
    return fallback
