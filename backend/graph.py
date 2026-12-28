import networkx as nx
from pydantic import BaseModel, Field
from .planner import Name


class Node(BaseModel):
    name: Name
    requires: list[Name] = Field(default_factory=list, max_length=40)


class Graph(BaseModel):
    nodes: list[Node]
    edges: list[tuple[str, str]]
    order: list[str]
    missing: list[str]
    closure: dict[str, list[str]]
    path: list[str]
    reasons: dict[str, dict[str, str]] = Field(default_factory=dict)


def analyze(
    nodes: list[Node], mastered: set[str], targets: list[str] | None = None
) -> Graph:
    g = nx.DiGraph()
    g.add_nodes_from(t.name for t in nodes)
    if len(g) != len(nodes):
        raise ValueError("Duplicate topic")
    names = set(g)
    g.add_edges_from((p, t.name) for t in nodes for p in t.requires)
    if not nx.is_directed_acyclic_graph(g):
        raise ValueError("Cyclic prerequisites")
    missing = sorted(set(g) - names)
    order = list(nx.lexicographical_topological_sort(g))
    active = g.subgraph(set(g) - mastered)
    needed = set()
    for name in names if targets is None else targets:
        if name not in names:
            raise ValueError("Unknown target")
        if name in active:
            needed.update({name} | nx.ancestors(active, name))
    return Graph(
        nodes=nodes,
        edges=sorted(g.edges),
        order=order,
        missing=missing,
        closure={n: sorted(nx.ancestors(g, n)) for n in order},
        path=[n for n in order if n in needed and n in names],
    )
