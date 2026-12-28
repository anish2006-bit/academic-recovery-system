"""Run python -m experiments.study with the advanced interpreter."""

import csv, json
from collections import Counter
from itertools import product
from math import ceil, sqrt
from pathlib import Path
from random import Random
from statistics import mean, median, stdev
from time import perf_counter
from backend.solver import Problem, Result, solve
from .plots import plots

OUT = Path(__file__).parent / "results"
METHODS = ["equal", "priority", "marginal"]


def scenarios():
    rng = Random(9327)
    for n, budget, case in product([5, 10, 20, 50], [60, 180, 360, 600], range(20)):
        density = 0.04 if case % 2 else 0.35
        rate = [0.006, 0.02, 0.06][case % 3]
        topics = []
        for i in range(n):
            topics.append(
                dict(
                    name=str(i),
                    minutes=rng.choice([15, 30, 60, 90]),
                    weight=rng.randint(1, 10),
                    mastery=rng.random() ** (2 if case % 4 < 2 else 0.6),
                    rate=rate * rng.uniform(0.5, 1.5),
                    deadline=int(budget * rng.choice([0.4, 0.7, 1])),
                    requires=[str(j) for j in range(i) if rng.random() < density][:40],
                )
            )
        yield Problem(
            topics=topics,
            available_minutes=budget,
            continuous=rng.choice([30, 60, 90]),
            revision=60 if case == 0 else 15,
        ), rate, density


def audit(p: Problem, r: Result) -> int:
    capacity = p.available_minutes
    if r.status == "infeasible":
        return int(
            p.revision + max(0, (p.revision - 1) // p.continuous) * p.pause <= capacity
        )
    topics = {t.name: t for t in p.topics}
    ready = {t.name for t in p.topics if t.mastery >= 0.8}
    spent = Counter()
    errors = int(len(r.revision_starts) * 15 != p.revision)
    end = run = 0
    for start in [s.start for s in r.study] + r.revision_starts:
        if start - end >= p.pause:
            run = 0
        run += 15
        errors += int(start < end or start + 15 > capacity or run > p.continuous)
        end = start + 15
    for s in r.study:
        t = topics[s.topic]
        spent[t.name] += s.minutes
        errors += int(
            s.minutes != 15
            or t.mastery >= 0.8
            or not t.available
            or s.start + s.minutes > t.deadline
            or not ready.issuperset(t.requires)
            or spent[t.name] > t.minutes
        )
        if spent[t.name] == t.minutes:
            ready.add(t.name)
    return errors


def timed(p: Problem):
    start = perf_counter()
    result = solve(p)
    return result, (perf_counter() - start) * 1000


def summary(rows: list[dict]) -> dict:
    values = [r["utility"] for r in rows]
    avg = mean(values)
    sd = stdev(values)
    margin = 1.96 * sd / sqrt(len(rows))
    runtimes = sorted(r["ms"] for r in rows)
    return dict(
        n=len(rows),
        mean=avg,
        median=median(values),
        sd=sd,
        ci95=[avg - margin, avg + margin],
        runtime=mean(runtimes),
        p95=runtimes[ceil(0.95 * len(rows)) - 1],
        violations=sum(r["errors"] for r in rows),
        **{
            k: mean(r[k] for r in rows if r[k] is not None)
            for k in [
                "recovered",
                "disruption",
                "utilization",
                "relative_pct",
                "gap_pct",
                "recovery_ms",
            ]
        },
    )


def main():
    rows = []
    reference = []
    for case, (p, rate, density) in enumerate(scenarios()):
        budget = p.available_minutes
        n = len(p.topics)
        small = n == 5 and budget <= 180
        optimum = None
        if small:
            for method in ["exact", "cp"]:
                result, ms = timed(p.model_copy(update={"method": method}))
                if method == "exact":
                    optimum = result.utility
                reference.append(
                    dict(
                        case=case,
                        method=method,
                        status=result.status,
                        utility=result.utility,
                        ms=ms,
                        gap=result.gap,
                        errors=audit(p, result),
                        limit=result.seconds_limit,
                        absolute_difference=abs(result.utility - optimum),
                    )
                )
        for method in METHODS:
            p.method = method
            r, ms = timed(p)
            if method == "equal":
                baseline = r.utility
            previous = {
                name: 15 * count
                for name, count in Counter(s.topic for s in r.study).items()
            }
            for loss in [10, 25, 50]:
                lost = budget * loss // 100
                reduced = p.model_copy(
                    update=dict(
                        previous=previous,
                        penalty=0.03,
                        available_minutes=budget - lost,
                        topics=[
                            t.model_copy(update={"deadline": max(0, t.deadline - lost)})
                            for t in p.topics
                        ],
                    )
                )
                revised, recovery_ms = timed(reduced)
                rows.append(
                    dict(
                        case=case,
                        method=method,
                        n=n,
                        budget=budget,
                        rate=rate,
                        density=density,
                        loss=loss,
                        status=r.status,
                        utility=r.utility,
                        ms=ms,
                        errors=audit(reduced, revised)
                        + (audit(p, r) if loss == 10 else 0),
                        utilization=100
                        * 15
                        * (len(r.study) + len(r.revision_starts))
                        / budget,
                        recovered=revised.utility,
                        recovery_ms=recovery_ms,
                        recovery_status=revised.status,
                        disruption=sum(
                            abs(
                                previous.get(t.name, 0) // 15
                                - sum(s.topic == t.name for s in revised.study)
                            )
                            for t in p.topics
                        ),
                        relative_pct=(
                            100 * (r.utility / baseline - 1) if baseline else None
                        ),
                        gap_pct=(
                            max(0, 100 * (1 - r.utility / optimum)) if optimum else None
                        ),
                    )
                )
    for name, data in [("study", rows), ("reference", reference)]:
        with (OUT / f"{name}.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(data[0]))
            writer.writeheader()
            writer.writerows(data)
    report = {}
    for method in METHODS:
        subset = [r for r in rows if r["method"] == method]
        initial = subset[::3]
        stats = summary(initial)
        for key in ["recovered", "disruption", "recovery_ms"]:
            stats[key] = mean(r[key] for r in subset)
        stats.update(
            violations=sum(r["errors"] for r in subset),
            rate_means={
                rate: mean(r["utility"] for r in initial if r["rate"] == rate)
                for rate in [0.006, 0.02, 0.06]
            },
            infeasible=sum(r["status"] == "infeasible" for r in initial),
            recovery_infeasible=sum(
                r["recovery_status"] == "infeasible" for r in subset
            ),
        )
        report[method] = stats
    (OUT / "study.json").write_text(json.dumps(report, indent=2))
    plots(OUT, rows, METHODS)


if __name__ == "__main__":
    main()
