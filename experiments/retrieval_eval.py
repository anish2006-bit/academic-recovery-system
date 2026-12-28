"""Synthetic passages. Each question has one relevant source ID."""

import json
from pathlib import Path
from math import log2
from statistics import mean
from time import perf_counter
from backend.db import Document
from backend.semantic import Engine, MiniLM, Query

DATA = [
    (
        "force",
        "Force equals mass multiplied by acceleration.",
        "How do I calculate force?",
    ),
    (
        "inertia",
        "Inertia is resistance to a change in motion.",
        "Why does a moving object keep moving?",
    ),
    (
        "heat",
        "Conduction transfers heat through direct contact.",
        "How does thermal energy travel between touching solids?",
    ),
    (
        "work",
        "Mechanical work is the dot product of force and displacement.",
        "Which dot product measures work?",
    ),
    (
        "charge",
        "An electron carries negative electric charge.",
        "What particle has a negative charge?",
    ),
    ("momentum", "Momentum is mass times velocity.", "What is momentum?"),
    (
        "pressure",
        "Pressure measures normal force per unit area.",
        "How much push is applied over a surface?",
    ),
    ("friction", "Friction opposes sliding between surfaces.", "What resists sliding?"),
    (
        "gravity",
        "Gravity attracts masses toward each other.",
        "Why do planets attract one another?",
    ),
    (
        "potential",
        "Gravitational potential energy depends on height.",
        "What stored energy changes with elevation?",
    ),
    (
        "kinetic",
        "Kinetic energy is proportional to speed squared.",
        "How is kinetic energy related to speed?",
    ),
    (
        "current",
        "Current is the rate of electric charge flow.",
        "How quickly does electricity flow?",
    ),
]


def evaluate(engine: Engine, mode: str) -> dict:
    docs = [
        Document(id=i, source=name, chunks=[dict(text=text, page=1, start=0)])
        for i, (name, text, _) in enumerate(DATA, 1)
    ]
    times = []
    ranks = []
    for name, _, query in DATA:
        start = perf_counter()
        hits = engine.search(docs, Query(text=query, k=3, mode=mode))
        times.append(1000 * (perf_counter() - start))
        ranks.append(next((i for i, h in enumerate(hits, 1) if h.source == name), 0))
    recall = mean(bool(i) for i in ranks)
    return dict(
        precision3=recall / 3,
        recall3=recall,
        mrr3=mean(1 / i if i else 0 for i in ranks),
        ndcg3=mean(1 / log2(i + 1) if i else 0 for i in ranks),
        mean_ms=mean(times),
        ranks=ranks,
    )


if __name__ == "__main__":
    model = MiniLM(".venv/advanced/minilm")
    report = {
        mode: evaluate(Engine(model), mode) for mode in ["bm25", "dense", "hybrid"]
    }
    Path("experiments/results/retrieval.json").write_text(json.dumps(report, indent=2))
    print(report)
