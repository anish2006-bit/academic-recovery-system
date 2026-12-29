"""Conservative English prose checks. The original page is never removed."""

import json
import os
import re
from functools import lru_cache
from pathlib import Path
from pydantic import BaseModel
from .db import Document

WORD = re.compile(r"[^\W\d_]{3,}", re.UNICODE)
COMMON = set(
    "the and this from then using use for with given let are that which when where show find what will how into have between these there can any each its such has".split()
)


class Quality(BaseModel):
    usable: bool
    score: float
    reason: str


@lru_cache(maxsize=1)
def vocabulary() -> set[str]:
    default = Path(__file__).resolve().parents[1] / ".venv/advanced/minilm"
    try:
        path = Path(os.getenv("MINILM_DIR") or default) / "tokenizer.json"
        return set(json.loads(path.read_bytes())["model"]["vocab"])
    except (OSError, KeyError, ValueError, TypeError):
        return set()


def damaged_math(text: str) -> bool:
    """Look for broken glyphs near equations, not normal LaTeX or operators."""
    for line in text.splitlines():
        if not re.search(r"[=<>]|[\u2200-\u22ff]|\\(?:frac|sum|int)\b", line):
            continue
        if re.search(r"\(cid:\d+\)|[\ufffd\ue000-\uf8ff]|\?{3,}|[@#$%]{4,}", line):
            return True
    return False


def assess(text: str) -> Quality:
    t = text.strip()
    if not t:
        return Quality(usable=False, score=0, reason="empty")
    if damaged_math(t):
        return Quality(usable=False, score=0.1, reason="damaged equation glyphs")
    bad = len(re.findall(r"[\ufffd\x00-\x08\x0b\x0e-\x1f]|\(cid:\d+\)|Ã.|â€", t))
    if bad and (bad >= 3 or bad * 50 >= len(t)):
        return Quality(usable=False, score=0, reason="encoding damage")
    words = WORD.findall(t.casefold())
    if not words:
        return Quality(usable=False, score=0, reason="no prose")
    density = sum(map(len, words)) / len(t)
    if len(t) <= 70 and len(words) < 6:
        if (
            len(t.splitlines()) <= 3
            and density >= 0.24
            and any(re.search(r"[aeiouy]|[^\x00-\x7f]", w) for w in words)
        ):
            return Quality(usable=True, score=0.65, reason="short text")
        return Quality(usable=False, score=0.1, reason="fragment")
    lexicon = vocabulary()
    latin = [w for w in words if w.isascii()]
    if lexicon and len(latin) >= 0.7 * len(words):
        familiar = sum(
            w in lexicon or (len(w) > 5 and w.removesuffix("s") in lexicon)
            for w in latin
        ) / max(1, len(latin))
    else:
        familiar = (
            min(1.0, sum(w in COMMON for w in words) * 6 / len(words)) if latin else 0.8
        )
    score = round(0.55 * familiar + 0.45 * min(density / 0.72, 1), 3)
    usable = density >= 0.38 and familiar >= 0.54 and score >= 0.58
    flattened = re.search(r"=\s*[^=\n]{0,60}[a-zA-Z]\d{2}[a-zA-Z]", t)
    return Quality(
        usable=usable,
        score=score,
        reason=(
            ("check equation layout" if flattened else "readable")
            if usable
            else "fragmented or unfamiliar text"
        ),
    )


def passages(doc: Document):
    pages = getattr(doc, "pages", None) or []
    blocked = {i for i, t in enumerate(pages, 1) if not assess(t).usable}
    for row in doc.chunks:
        if row["page"] not in blocked and assess(row["text"]).usable:
            yield row
