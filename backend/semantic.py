import os
from importlib.util import find_spec
from functools import lru_cache
from pathlib import Path
from typing import Literal, Protocol
from pydantic import BaseModel, Field
from .db import Document
from .quality import passages
from .documents import Kind
from .retrieval import Encoder, Hit, Search
from .planner import Name


class MiniLM:
    def __init__(self, directory: str):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        folder = Path(directory)
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=256)
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(
            str(folder / "model.onnx"), options, providers=["CPUExecutionProvider"]
        )

    def encode(self, text: str) -> list[float]:
        import numpy as np

        encoded = self.tokenizer.encode(text)
        inputs = {
            k: np.array([v], dtype=np.int64)
            for k, v in dict(
                input_ids=encoded.ids,
                attention_mask=encoded.attention_mask,
                token_type_ids=encoded.type_ids,
            ).items()
        }
        hidden = self.session.run(None, inputs)[0][0]
        pooled = hidden.mean(axis=0)
        return (pooled / max(float(np.linalg.norm(pooled)), 1e-12)).tolist()


class Reranker(Protocol):
    def predict(self, pairs: list[tuple[str, str]]) -> list[float]: ...


class Query(BaseModel):
    text: str = Field(min_length=1, max_length=1500, pattern=r"\S")
    mode: Literal["bm25", "dense", "hybrid"] = "bm25"
    k: int = Field(5, ge=1, le=50)
    kind: Kind | None = None
    year: int | None = None
    source: Name | None = None
    rerank: bool = False


class Engine:
    def __init__(
        self, encoder: Encoder | None = None, reranker: Reranker | None = None
    ):
        self.vector = lru_cache(4096)(encoder.encode) if encoder else None
        self.reranker = reranker

    def search(self, docs: list[Document], q: Query) -> list[Hit]:
        docs = [
            d
            for d in docs
            if all(
                getattr(d, k) == v
                for k, v in (("kind", q.kind), ("year", q.year), ("source", q.source))
                if v is not None
            )
        ]
        hits = [
            Hit(document_id=d.id, source=d.source, score=0, **row)
            for d in docs
            for row in passages(d)
        ]
        ranks = []
        if q.mode != "dense":
            ranks.append(Search().query(docs, q.text, len(hits)))
        if q.mode != "bm25":
            if not self.vector:
                raise RuntimeError("Local encoder unavailable")
            query = self.vector(q.text)
            for h in hits:
                h.score = sum(
                    a * b for a, b in zip(query, self.vector(h.text), strict=True)
                )
            ranks.append(
                sorted((h for h in hits if h.score > 0), key=lambda h: -h.score)
            )
        unique = {}
        for ranking in ranks:
            seen = set()
            for i, h in enumerate(ranking, 1):
                text = " ".join(h.text.casefold().split())
                # Repeated cues can refer to different moments or recordings.
                key = (h.document_id, h.page, text) if h.transcript else text
                if key in seen:
                    continue
                seen.add(key)
                if q.mode == "hybrid":
                    h.score = 1 / (60 + i) + (unique[key].score if key in unique else 0)
                unique[key] = h
        result = sorted(unique.values(), key=lambda h: -h.score)
        if q.rerank and result:
            if self.reranker is None:
                raise RuntimeError("Local reranker unavailable")
            result = result[: max(q.k, 20)]
            scores = self.reranker.predict([(q.text, h.text) for h in result])
            for h, s in zip(result, scores, strict=True):
                h.score = float(s)
            result.sort(key=lambda h: -h.score)
        return result[: q.k]


def model_path() -> str | None:
    if os.getenv("MINILM_DIR"):
        return os.environ["MINILM_DIR"]
    folder = Path(__file__).resolve().parents[1] / ".venv" / "advanced" / "minilm"
    if (
        not os.getenv("LOCAL_EMBEDDINGS")
        and find_spec("onnxruntime")
        and find_spec("tokenizers")
        and all((folder / f).is_file() for f in ("tokenizer.json", "model.onnx"))
    ):
        return str(folder)
    return None


@lru_cache(maxsize=4)
def configured(dense: bool, rerank: bool) -> Engine:
    from .retrieval import LocalEncoder

    encoder = None
    ranker = None
    try:
        if dense:
            if path := model_path():
                encoder = MiniLM(path)
            else:
                encoder = LocalEncoder(os.environ["LOCAL_EMBEDDINGS"])
        if rerank:
            from sentence_transformers import CrossEncoder

            ranker = CrossEncoder(
                os.environ["LOCAL_RERANKER"], local_files_only=True, device="cpu"
            )
    except Exception as exc:
        raise RuntimeError("Local model unavailable") from exc
    return Engine(encoder, ranker)
