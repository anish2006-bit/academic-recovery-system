"""Course-local concept discovery. No subject-specific vocabulary or network calls."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from math import log
import re
from pydantic import BaseModel
from . import db, evidence, graph, quality

HEADER = re.compile(
    r"^\s*(?:chapter|section|lecture|topic|unit|module)\s*[\d.IVX]*\s*[:.)-]?\s+(.{3,72})$",
    re.I,
)
SECTION_NOISE = re.compile(r"^\s*part\s+[a-z0-9ivx]+\s*[-:–—]", re.I)
NOISE = set(
    """hence during queries query issue hrs autumn spring winter summer inside down determine within choose
estimate exact method order leading form initial final except observe calculate equations valid including non
obtained corresponding solution provide apply set known different ask factor explain suppose valid written
following write assume construct appropriate shown express below check plot draw give now calculate general
further only belong describe full short long briefly total based used deduce derived get problem year
teacher instructor name marks university date paper class exam online email contact exam division physicsdepartment""".split()
)


class Reference(BaseModel):
    document_id: int
    kind: str
    page: int
    start_seconds: float | None = None
    end_seconds: float | None = None
    video_id: str | None = None


class Concept(BaseModel):
    name: str
    aliases: list[str]
    evidence: list[Reference]
    score: float


class Suggestion(BaseModel):
    parent: str
    child: str
    confidence: float
    explanation: str
    source: Reference


@dataclass
class Passage:
    ref: Reference
    text: str


def normalized_label(label: str) -> str:
    words = label.split()
    if not words:
        return ""
    cleaned = [
        word if word.isupper() and len(word) <= 4 else word.casefold() for word in words
    ]
    cleaned[0] = cleaned[0].capitalize()
    return " ".join(cleaned)


def pages(docs: list[db.Document]) -> list[Passage]:
    result = []
    for d in docs:
        cues = {row["page"]: row for row in d.chunks if row.get("transcript")}
        for i, text in enumerate(d.pages, 1):
            if not quality.assess(text).usable:
                continue
            cue = cues.get(i, {})
            ref = Reference(
                document_id=d.id,
                kind="transcript" if cue else d.kind,
                page=i,
                start_seconds=cue.get("start_seconds"),
                end_seconds=cue.get("end_seconds"),
                video_id=cue.get("video_id"),
            )
            if d.kind == "exam" and i == 1:
                header = re.search(
                    r"(?im)^.*(?:total|full|max(?:imum)?)\s+marks?.*$", text
                )
                if header:
                    text = text[header.end() :]
            if text.strip():
                result.append(Passage(ref, text))
    return result


def candidates(text: str):
    for line in text.splitlines():
        line = line.strip()
        # Common syllabus headings and OCR-separated numbered outlines.
        numbered = re.fullmatch(
            r"(?:\d+(?:\.\d+)+[.)]?|\d+[.)])\s+([^?!:;=]{4,70})", line
        )
        if (
            numbered
            and len(numbered[1].split()) <= 5
            and numbered[1].istitle()
            and not numbered[1].endswith(".")
        ):
            line = numbered[1]
        if not line or SECTION_NOISE.match(line) or "=" in line:
            continue
        letters = sum(char.isalpha() for char in line)
        if letters < 3 or (len(line) - letters) / len(line) > 0.35:
            continue
        head = HEADER.fullmatch(line)
        title = (head[1] if head else line).strip(" :")
        if (
            (head or (title.istitle() and not re.search(r"[.?!,()@]", line)))
            and 1 <= len(title.split()) <= 5
            and evidence.terms(title)
        ):
            yield normalized_label(title), True
        # Keep contiguous terms. Removing stop words before building phrases invents phrases.
        words = re.findall(r"[^\W\d_]+|\d+|[.,:;!?()=/]", line.lower())
        prev = ""
        for w in words:
            if not evidence.terms(w) or w in NOISE or len(w) > 36:
                prev = ""
                continue
            if len(w) >= 7:
                yield normalized_label(w), False
            if prev and len(prev) + len(w) >= 9:
                yield normalized_label(prev + " " + w), False
            prev = w


def discover(
    passages: list[Passage], existing: list[graph.Node], limit: int, vector
) -> list[Concept]:
    counts = defaultdict(Counter)
    labels = defaultdict(Counter)
    titles = set()
    for i, p in enumerate(passages):
        for phrase, title in candidates(p.text):
            key = tuple(evidence.stem(w) for w in phrase.split())
            if len(counts) >= 50000 and key not in counts:
                continue
            labels[key][phrase] += 1
            counts[key][i] += 1
            if title:
                titles.add(key)
    ranked = []
    for key, occ in counts.items():
        frequency = sum(occ.values())
        heading = key in titles
        if not heading and (frequency < 2 or len(key) == 1 and len(occ) < 3):
            continue
        label = labels[key].most_common(1)[0][0]
        if len(label) > 90 or not evidence.terms(label):
            continue
        idf = 1 + log((1 + len(passages)) / (1 + len(occ)))
        score = sum(1 + log(n) for n in occ.values()) * idf
        kinds = {passages[i].ref.kind for i in occ}
        score *= 1 + 0.35 * (len(kinds) - 1)
        if len(key) > 1:
            score *= 1.65
        if heading:
            score += 10
        ranked.append((score, label, key))
    result = []
    for score, label, key in sorted(ranked, key=lambda x: (-x[0], x[1]))[:100]:
        refs = [passages[i].ref for i in counts[key]]
        if not label.isupper():
            label = label[0].upper() + label[1:]
        if any(evidence.terms(node.name) == evidence.terms(label) for node in existing):
            continue
        same = next(
            (
                t
                for t in result
                if evidence.terms(t.name) == evidence.terms(label)
                or (vector and evidence.similarity(label, t.name, vector) >= 0.91)
            ),
            None,
        )
        if same:
            same.aliases.append(label)
            same.evidence.extend(r for r in refs if r not in same.evidence)
        elif len(result) < limit:
            result.append(
                Concept(name=label, aliases=[], evidence=refs, score=round(score, 3))
            )

    return result


def propose(nodes: list[graph.Node], passages: list[Passage]) -> list[Suggestion]:
    graph.analyze(nodes, set())
    proposed_nodes = list(nodes)
    known = {node.name: node for node in nodes}
    accepted: list[Suggestion] = []
    edges = {(parent, node.name) for node in nodes for parent in node.requires}

    def mentions(text: str, node: graph.Node) -> bool:
        return bool(
            re.search(r"(?<!\w)" + re.escape(node.name) + r"(?!\w)", text, re.I)
        )

    def add(
        parent: str,
        child: str,
        passage: Passage,
        confidence: float,
        reason: str,
    ) -> None:
        edge = (parent, child)
        if (
            parent == child
            or parent not in known
            or child not in known
            or edge in edges
        ):
            return
        updated = [
            node.model_copy(
                update={
                    "requires": list(
                        dict.fromkeys(
                            [*node.requires, parent]
                            if node.name == child
                            else node.requires
                        )
                    )
                }
            )
            for node in proposed_nodes
        ]
        try:
            graph.analyze(updated, set())
        except ValueError:
            return
        edges.add(edge)
        accepted.append(
            Suggestion(
                parent=parent,
                child=child,
                source=passage.ref,
                confidence=confidence,
                explanation=reason[:320],
            )
        )

        proposed_nodes[:] = updated

    headings: list[tuple[Passage, str]] = []
    for passage in passages:
        if passage.ref.kind not in {"notes", "syllabus", "transcript"}:
            continue
        for line in passage.text.splitlines():
            match = HEADER.fullmatch(line.strip())
            if not match:
                continue
            title = match[1].strip()
            matches = [
                node.name
                for node in nodes
                if mentions(title, node)
                or (
                    evidence.terms(node.name)
                    and evidence.terms(node.name).issubset(evidence.terms(title))
                )
            ]
            if len(matches) == 1 and (not headings or headings[-1][1] != matches[0]):
                headings.append((passage, matches[0]))
    for passage in passages:
        for sentence in re.split(r"[.!?;\n]", passage.text):
            match = re.search(
                r"\b(requires?|depends on|builds on|based on|using|prerequisites?|is (?:a )?prerequisite for|is required for|must precede|is needed for|relies on|assumes knowledge of)\b",
                sentence,
                re.I,
            )
            if not match:
                continue
            left = sentence[: match.start()]
            right = sentence[match.end() :]
            children = [node.name for node in nodes if mentions(left, node)]
            parents = [node.name for node in nodes if mentions(right, node)]
            if re.match(r"(?:is |must )", match[0], re.I):
                parents, children = children, parents
            if len(children) != 1 or len(parents) != 1:
                continue
            if re.search(
                r"\b(not|never|without|no|neither|unnecessary)\b", sentence, re.I
            ):
                continue
            add(
                parents[0],
                children[0],
                passage,
                0.62 if match[0].lower() == "using" else 0.85,
                sentence.strip(),
            )
    for (before, parent), (after, child) in zip(headings, headings[1:]):
        if before.ref.document_id == after.ref.document_id and parent != child:
            add(
                parent,
                child,
                after,
                0.55,
                f"Section order suggests {parent} precedes {child}; review this prerequisite.",
            )

    return accepted
