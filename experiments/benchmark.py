"""Synthetic simulation. Run python -m experiments.benchmark from repository root."""

from collections import Counter
from random import Random
from time import perf_counter
from statistics import mean
from backend.optimization import Window, Target, Slot, allocate, gain
from backend.planner import schedule

METHODS = ("baseline", "equal", "priority", "marginal", "dp")


def sample(rng: Random) -> Window:
    topics = []
    for i in range(10):
        duration = rng.choice([30, 45, 60, 75])
        topics.append(
            Target(
                name=str(i),
                weight=rng.randint(1, 10),
                mastery=rng.random(),
                minutes=duration,
                rate=1 / duration,
                requires=[str(rng.randrange(i))] if i and rng.random() < 0.4 else [],
            )
        )
    return Window(topics=topics, available_minutes=180)


def solve(w: Window, method: str, elapsed: int = 0) -> list[Slot]:
    if method == "baseline":
        plan = schedule(
            w.model_copy(update={"available_minutes": w.available_minutes - elapsed})
        )
        return [
            Slot(topic=s.topic, start=s.start_minute + elapsed, minutes=s.minutes)
            for s in plan.sessions
        ]
    return allocate(w.model_copy(update={"algorithm": method}), elapsed).sessions


def audit(w: Window, slots: list[Slot], elapsed: int = 0) -> tuple[float, int, int]:
    topics = {t.name: t for t in w.topics}
    ready = {n for n, t in topics.items() if t.mastery >= 0.8}
    spent = Counter()
    errors = 0
    end = elapsed
    for i, s in enumerate(slots):
        t = topics[s.topic]
        spent[s.topic] += s.minutes
        errors += int(
            s.start < end + (w.break_minutes if i else 0)
            or s.minutes <= 0
            or s.minutes % 15 != 0
            or not t.available
            or t.mastery >= 0.8
            or not ready.issuperset(t.requires)
            or spent[s.topic] > t.minutes
        )
        end = s.start + s.minutes
        errors += int(end > min(t.deadline, w.available_minutes - w.revision_minutes))
        if spent[s.topic] >= t.minutes:
            ready.add(s.topic)
    return (
        sum(gain(t, spent[n]) for n, t in topics.items()),
        sum(spent.values()),
        errors,
    )


def benchmark(seed: int = 2026, count: int = 30) -> None:
    rng = Random(seed)
    windows = [sample(rng) for _ in range(count)]
    print(
        f"SYNTHETIC SIMULATION seed={seed} cases={count} budget=180 minutes, first 15 minutes lost"
    )
    print(
        "method utility violations mean_ms utilization_pct recovery_utility recovery_ms"
    )
    for method in METHODS:
        rows = []
        for w in windows:
            start = perf_counter()
            initial = solve(w, method)
            middle = perf_counter()
            revised = solve(w, method, 15)
            finish = perf_counter()
            utility, used, errors = audit(w, initial)
            recovery, _, more = audit(w, revised, 15)
            rows.append(
                (
                    utility,
                    errors + more,
                    1000 * (middle - start),
                    100 * used / w.available_minutes,
                    recovery,
                    1000 * (finish - middle),
                )
            )
        print(
            method,
            *(
                sum(col) if i == 1 else round(mean(col), 4)
                for i, col in enumerate(zip(*rows))
            ),
        )


if __name__ == "__main__":
    benchmark()
