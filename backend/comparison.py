from collections import Counter
from time import perf_counter
from pydantic import BaseModel
from .optimization import Window, Allocation, allocate
from .planner import BLOCK


class Measurement(BaseModel):
    allocation: Allocation
    runtime_ms: float
    constraint_violations: int
    utilization_pct: float


class Comparison(Measurement):
    recovery: Measurement | None = None


def measure(
    window: Window, elapsed: int = 0, previous: dict[str, int] | None = None
) -> Measurement:
    start = perf_counter()
    result = allocate(window, elapsed, previous=previous)
    runtime = (perf_counter() - start) * 1000
    topics = {t.name: t for t in window.topics}
    ready = {t.name for t in window.topics if t.mastery >= 0.8}
    spent = Counter()
    violations = 0
    end = elapsed
    for i, slot in enumerate(result.sessions):
        topic = topics[slot.topic]
        spent[topic.name] += slot.minutes
        earliest = end + (window.break_minutes if i else 0)
        end = slot.start + slot.minutes
        violations += int(
            slot.start < earliest
            or slot.minutes <= 0
            or slot.minutes % BLOCK != 0
            or topic.mastery >= 0.8
            or not topic.available
            or not ready.issuperset(topic.requires)
            or spent[topic.name] > topic.minutes
            or end
            > min(topic.deadline, window.available_minutes - window.revision_minutes)
        )
        if spent[topic.name] == topic.minutes:
            ready.add(topic.name)
    minutes = window.available_minutes - elapsed
    return Measurement(
        allocation=result,
        runtime_ms=runtime,
        constraint_violations=violations,
        utilization_pct=100 * sum(spent.values()) / minutes if minutes else 0,
    )


def compare(window: Window, lost_minutes: int | None) -> dict[str, Comparison]:
    if lost_minutes is not None and lost_minutes > window.available_minutes:
        raise ValueError("Lost time exceeds the study window")
    results = {}
    for method in ("equal", "priority", "marginal", "dp"):
        candidate = window.model_copy(update=dict(algorithm=method))
        initial = measure(candidate)
        recovery = None
        if lost_minutes is not None:
            previous = {
                slot.topic: slot.minutes for slot in initial.allocation.sessions
            }
            recovery = measure(candidate, lost_minutes, previous)
        results[method] = Comparison(**initial.model_dump(), recovery=recovery)
    return results
