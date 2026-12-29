from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from . import public_tutor, providers, rag, semantic, solver, tutor, workflow
from .routes import Course, DB, resources, root
from .retrieval import Hit

router = APIRouter(prefix="/api", tags=["Academic assistance"])


class Availability(BaseModel):
    provider: str
    private_generation: bool
    dense: bool
    reranker: bool
    local_available: bool | None


@router.get("/ai/status")
def availability(probe: bool = False) -> Availability:
    import os

    provider = providers.select_provider()
    return Availability(
        local_available=(
            providers.local_available(provider.model)
            if probe
            and isinstance(provider, providers.Remote)
            and provider.name == "ollama"
            else None
        ),
        provider=provider.name if provider else "disabled",
        private_generation=bool(provider and provider.name == "ollama"),
        dense=bool(semantic.model_path() or os.getenv("LOCAL_EMBEDDINGS")),
        reranker=bool(os.getenv("LOCAL_RERANKER")),
    )


@router.post("/ai/solve")
def solve(problem: solver.Problem) -> solver.Result:
    return solver.solve(problem)


@router.post(root + "/ai/search")
def search(c: Course, s: DB, query: semantic.Query) -> list[Hit]:
    try:
        return semantic.configured(query.mode != "bm25", query.rerank).search(
            rag.course_scoped_documents(resources(s, c)), query
        )
    except RuntimeError as exc:
        raise HTTPException(503, "Local model unavailable") from exc


@router.post(root + "/ai/ask")
def ask(c: Course, s: DB, query: rag.Ask) -> rag.Answer:
    try:
        engine = semantic.configured(query.mode != "bm25", query.rerank)
        hits = rag.context(engine, resources(s, c), query)
    except RuntimeError as exc:
        raise HTTPException(503, "Local model unavailable") from exc
    return rag.answer(query, hits, providers.select_provider())


@router.post(root + "/ai/tutor")
def teach(c: Course, s: DB, lesson: tutor.Lesson) -> tutor.Teaching:
    try:
        return workflow.lesson_result(s, c, lesson)
    except RuntimeError as exc:
        raise HTTPException(503, "Local model unavailable") from exc


@router.post(root + "/ai/workflow")
def execute(c: Course, s: DB, action: workflow.Action) -> workflow.Outcome:
    return workflow.run(s, c, action)


@router.post("/ai/public-tutor")
def public_lesson(body: public_tutor.PublicPrompt) -> public_tutor.PublicResult:
    return public_tutor.generate(body)
