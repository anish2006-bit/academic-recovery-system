from math import exp
from typing import Literal
from pydantic import BaseModel, Field
from .planner import Request, Topic, BLOCK


class Target(Topic):
    rate: float = Field(0.02, gt=0, le=1)
    available: bool = True
    deadline: int = Field(1440, ge=0, le=1440)
    minutes: int = Field(60, ge=15, le=1440, multiple_of=15)


class Window(Request):
    topics: list[Target] = Field(min_length=1, max_length=40)
    algorithm: Literal["equal", "priority", "marginal", "dp"] = "marginal"
    break_minutes: int = Field(0, ge=0, le=120)
    revision_minutes: int = Field(0, ge=0, le=1440)
    penalty: float = Field(0, ge=0, le=100)


class Slot(BaseModel):
    topic: str
    start: int
    minutes: int


class Allocation(BaseModel):
    sessions: list[Slot]
    utility: float
    deferred: dict[str, str]
    unused: int
    disruption: float


def gain(t: Target, m: int, done: int = 0) -> float:
    return t.weight * (1 - t.mastery) * exp(-t.rate * done) * (1 - exp(-t.rate * m))


def allocate(
    w: Window,
    elapsed: int = 0,
    completed: dict[str, int] | None = None,
    previous: dict[str, int] | None = None,
) -> Allocation:
    done = completed or {}
    cleared = {
        t.name for t in w.topics if t.mastery >= 0.8 or done.get(t.name, 0) >= t.minutes
    }
    pending = {t.name: t for t in w.topics if t.name not in cleared}
    ordered = []
    seen = set(cleared)
    while pending:
        t = min(
            (x for x in pending.values() if seen.issuperset(x.requires)),
            key=lambda x: x.deadline,
        )
        ordered.append(pending.pop(t.name))
        seen.add(t.name)
    limit = max(elapsed, w.available_minutes - w.revision_minutes)

    def cap(t: Target) -> int:
        return t.minutes - done.get(t.name, 0)

    def change(t: Target, m: int) -> float:
        return abs(previous.get(t.name, 0) - m) / BLOCK if previous is not None else 0

    def score(t: Target, m: int) -> float:
        return gain(t, m, done.get(t.name, 0)) - w.penalty * change(t, m)

    def render(amounts: dict[str, int]) -> list[Slot] | None:
        slots = []
        time = elapsed
        for t in ordered:
            m = amounts.get(t.name, 0)
            if m:
                time += w.break_minutes if slots else 0
                if time + m > min(limit, t.deadline):
                    return None
                slots.append(Slot(topic=t.name, start=time, minutes=m))
                time += m
        return slots

    amounts = {}
    if w.algorithm == "dp":
        # Retain only prerequisite flags consumed by future topics.
        states = {(elapsed, frozenset()): (0.0, {})}
        for i, t in enumerate(ordered):
            future = {p for x in ordered[i + 1 :] for p in x.requires}
            next_states = {}
            for (time, ready), (value, choices) in states.items():
                eligible = t.available and (ready | cleared).issuperset(t.requires)
                for m in range(0, (cap(t) if eligible else 0) + 1, BLOCK):
                    end = time + m + (w.break_minutes if m and time > elapsed else 0)
                    if m and end > min(limit, t.deadline):
                        break
                    unlocked = ready | {t.name} if m == cap(t) else ready
                    key = end, unlocked.intersection(future)
                    candidate = value + score(t, m)
                    if key not in next_states or candidate > next_states[key][0]:
                        next_states[key] = candidate, {**choices, t.name: m}
            states = dict(
                sorted(next_states.items(), key=lambda item: -item[1][0])[:512]
            )
        amounts = max(states.values(), key=lambda pair: pair[0])[1]
    else:
        ready = set(cleared)
        while True:
            options = []
            for t in ordered:
                m = amounts.get(t.name, 0)
                if not t.available or m >= cap(t) or not ready.issuperset(t.requires):
                    continue
                delta = score(t, m + BLOCK) - score(t, m)
                if delta < 0 or render({**amounts, t.name: m + BLOCK}) is None:
                    continue
                priority = {
                    "equal": -m,
                    "priority": t.weight * (1 - t.mastery),
                    "marginal": delta,
                }[w.algorithm]
                options.append((priority, t))
            if not options:
                break
            chosen = max(options, key=lambda pair: pair[0])[1]
            amounts[chosen.name] = amounts.get(chosen.name, 0) + BLOCK
            if amounts[chosen.name] == cap(chosen):
                ready.add(chosen.name)
    slots = render(amounts)
    assert slots is not None
    complete = cleared | {t.name for t in ordered if amounts.get(t.name) == cap(t)}
    deferred = {}
    for t in ordered:
        if t.name not in complete:
            deferred[t.name] = (
                "unavailable"
                if not t.available
                else (
                    "prerequisite incomplete"
                    if not complete.issuperset(t.requires)
                    else "budget, deadline or allocation trade-off"
                )
            )
    return Allocation(
        sessions=slots,
        utility=sum(
            gain(t, amounts.get(t.name, 0), done.get(t.name, 0)) for t in ordered
        ),
        deferred=deferred,
        unused=limit - (slots[-1].start + slots[-1].minutes if slots else elapsed),
        disruption=sum(change(t, amounts.get(t.name, 0)) for t in w.topics),
    )
