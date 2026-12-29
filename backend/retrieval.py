from collections import Counter
from functools import lru_cache
from math import log
from typing import Protocol
import re
from pydantic import BaseModel
from .db import Document
from .quality import passages


def tokens(text: str) -> list[str]:
    return re.findall(r"\w+", text.casefold())


class Encoder(Protocol):
    def encode(self, text: str) -> list[float]: ...


class LocalEncoder:
    def __init__(self, path: str):
        from sentence_transformers import SentenceTransformer

        self.model = SentenceTransformer(path, local_files_only=True, device="cpu")

    def encode(self, text: str) -> list[float]:
        return self.model.encode(text, normalize_embeddings=True).tolist()


class Hit(BaseModel):
    document_id: int
    source: str
    page: int
    start: int
    text: str
    score: float
    transcript: bool = False
    start_seconds: float | None = None
    end_seconds: float | None = None
    video_id: str | None = None


class Search:
    def __init__(self, provider: Encoder | None = None):
        self.vector = lru_cache(2048)(provider.encode) if provider else None

    def query(self, docs: list[Document], query: str, k: int = 5) -> list[Hit]:
        rows = [
            dict(document_id=d.id, source=d.source, **chunk)
            for d in docs
            for chunk in passages(d)
        ]
        if not rows or k < 1:
            return []
        counts = [Counter(tokens(r["text"])) for r in rows]
        n = len(rows)
        avg = sum(c.total() for c in counts) / n or 1
        df = Counter(t for c in counts for t in c)
        terms = sorted(set(tokens(query)))
        scores = [
            sum(
                log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
                * c[t]
                * 2.5
                / (c[t] + 1.5 * (0.25 + 0.75 * c.total() / avg))
                for t in terms
                if c[t]
            )
            for c in counts
        ]

        def rank(values: list[float]) -> list[int]:
            return sorted(
                (i for i, v in enumerate(values) if v > 0), key=lambda i: -values[i]
            )

        if self.vector:
            q = self.vector(query)
            semantic = [
                sum(a * b for a, b in zip(q, self.vector(r["text"]), strict=True))
                for r in rows
            ]
            fused = Counter()
            for order in (rank(scores), rank(semantic)):
                for pos, i in enumerate(order, 1):
                    fused[i] += 1 / (60 + pos)
            scores = [fused[i] for i in range(n)]
        return [Hit(**rows[i], score=scores[i]) for i in rank(scores)[:k]]
