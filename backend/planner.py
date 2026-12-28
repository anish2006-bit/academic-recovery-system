from math import exp
from typing import Annotated
from pydantic import BaseModel, Field, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
BLOCK = 15


class Topic(BaseModel):
    name: Name
    weight: float = Field(gt=0, le=100)
    mastery: float = Field(ge=0, le=1)
    minutes: int = Field(default=60, ge=15, le=1440)
    requires: list[Name] = Field(default_factory=list, max_length=40)


class Request(BaseModel):
    available_minutes: int = Field(ge=0, le=1440)
    topics: list[Topic] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def check_graph(self):
        graph = {t.name: set(t.requires) for t in self.topics}
        if len(graph) != len(self.topics):
            raise ValueError("Use unique topic names")
        if any(deps - graph.keys() for deps in graph.values()):
            raise ValueError("Unknown prerequisite")
        done = set()
        while len(done) < len(graph):
            ready = {name for name, deps in graph.items() if deps <= done} - done
            if not ready:
                raise ValueError("Cyclic prerequisites")
            done.update(ready)
        return self


class Session(BaseModel):
    topic: str
    start_minute: int
    minutes: int
    reason: str


class Plan(BaseModel):
    sessions: list[Session]
    unused_minutes: int
    deferred: list[str]


def schedule(request: Request) -> Plan:
    topics = {t.name: t for t in request.topics}
    spent = dict.fromkeys(topics, 0)
    ready = {t.name for t in topics.values() if t.mastery >= 0.8}
    sessions = []
    remaining = request.available_minutes
    while remaining >= BLOCK:
        options = []
        for t in topics.values():
            if t.name in ready or not ready.issuperset(t.requires):
                continue
            gain = t.weight * (1 - t.mastery) * exp(-spent[t.name] / t.minutes)
            options.append((gain * (1 - exp(-BLOCK / t.minutes)), t))
        if not options:
            break
        _, chosen = max(options, key=lambda pair: pair[0])
        name = chosen.name
        sessions.append(Session(topic=name, start_minute=request.available_minutes - remaining,
                                minutes=BLOCK, reason=f"Highest eligible estimated gain. Weight {chosen.weight:g}, initial mastery {chosen.mastery:.0%}."))
        spent[name] += BLOCK
        remaining -= BLOCK
        if spent[name] >= chosen.minutes:
            ready.add(name)
    return Plan(sessions=sessions, unused_minutes=remaining,
                deferred=[name for name in topics if name not in ready])
