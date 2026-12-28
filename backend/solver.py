from collections import Counter
from typing import Literal
from pydantic import BaseModel, Field, model_validator
from .optimization import Target, Slot, gain
from .planner import BLOCK, Request, Name


class Problem(Request):
    topics: list[Target] = Field(min_length=1, max_length=60)
    method: Literal["equal", "priority", "marginal", "exact", "cp"] = "marginal"
    revision: int = Field(0, ge=0, le=1440, multiple_of=15)
    continuous: int = Field(60, ge=15, le=1440, multiple_of=15)
    pause: int = Field(5, ge=1, le=120)
    previous: dict[Name, int] = Field(default_factory=dict)
    penalty: float = Field(0, ge=0, le=100)
    seconds: float = Field(2, gt=0, le=10)

    @model_validator(mode="after")
    def validate_previous(self):
        if self.previous.keys() - {t.name for t in self.topics} or any(
            v < 0 or v > 1440 or v % BLOCK for v in self.previous.values()
        ):
            raise ValueError(
                "Previous allocations must be known topics in whole blocks"
            )
        if self.method == "exact" and (
            len(self.topics) > 7 or self.available_minutes > 180
        ):
            raise ValueError("Exact search limited to seven topics and 180 minutes")
        return self


class Result(BaseModel):
    status: str
    study: list[Slot] = Field(default_factory=list)
    revision_starts: list[int] = Field(default_factory=list)
    utility: float = 0
    disruption: int = 0
    objective: float = 0
    gap: float | None = None
    seconds_limit: float | None = None


def calendar(p: Problem) -> list[int]:
    return [
        i * BLOCK + (i * BLOCK // p.continuous) * p.pause
        for i in range(p.available_minutes // BLOCK)
        if (i + 1) * BLOCK + (i * BLOCK // p.continuous) * p.pause
        <= p.available_minutes
    ]


def value(p: Problem, t: Target, count: int) -> float:
    return gain(t, count * BLOCK) - (p.penalty if p.previous else 0) * abs(
        count - p.previous.get(t.name, 0) // BLOCK
    )


def solve(p: Problem) -> Result:
    times = calendar(p)
    reserve = p.revision // BLOCK
    if reserve > len(times):
        return Result(status="infeasible")
    available = times[: len(times) - reserve]
    topics = p.topics
    gap = None
    limit = None
    if p.method == "cp":
        from .cp_solver import optimize

        order, status, gap = optimize(p, available)
        limit = p.seconds
        if order is None:
            return Result(status=status, seconds_limit=limit)
    else:
        exact = p.method == "exact"
        status = "exact" if exact else "heuristic"
        gap = 0 if exact else None
        index = {t.name: i for i, t in enumerate(topics)}
        needs = [
            [index[n] for n in t.requires if topics[index[n]].mastery < 0.8]
            for t in topics
        ]
        empty = (0,) * len(topics)
        states = {empty: (0.0, ())}
        best = 0.0
        order = ()
        for start in available:
            following = {}
            for counts, (total, path) in states.items():
                candidates = []
                for i, t in enumerate(topics):
                    n = counts[i]
                    if (
                        not t.available
                        or t.mastery >= 0.8
                        or n * BLOCK >= t.minutes
                        or start + BLOCK > t.deadline
                    ):
                        continue
                    if any(counts[j] * BLOCK < topics[j].minutes for j in needs[i]):
                        continue
                    delta = value(p, t, n + 1) - value(p, t, n)
                    rank = {"equal": -n, "priority": t.weight * (1 - t.mastery)}.get(
                        p.method, delta
                    )
                    if exact or delta >= 0:
                        candidates.append((rank, i, delta))
                if candidates and not exact:
                    candidates = [max(candidates, key=lambda x: x[0])]
                for _, i, delta in candidates:
                    key = counts[:i] + (counts[i] + 1,) + counts[i + 1 :]
                    if key in following:
                        continue
                    following[key] = (total + delta, path + (i,))
                    if total + delta > best or not exact:
                        best, order = following[key]
            states = following
            if not states:
                break
    slots = [
        Slot(topic=topics[i].name, start=times[j], minutes=BLOCK)
        for j, i in enumerate(order)
    ]
    counts = Counter(order)
    utility = sum(gain(t, BLOCK * counts[i]) for i, t in enumerate(topics))
    disruption = (
        sum(
            abs(counts[i] - p.previous.get(t.name, 0) // BLOCK)
            for i, t in enumerate(topics)
        )
        if p.previous
        else 0
    )
    return Result(
        status=status,
        study=slots,
        revision_starts=times[len(order) : len(order) + reserve],
        utility=utility,
        disruption=disruption,
        objective=utility - p.penalty * disruption,
        gap=gap,
        seconds_limit=limit,
    )
