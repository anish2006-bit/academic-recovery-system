import os, re, shutil, subprocess
from tempfile import TemporaryDirectory
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, HTTPException, Response
from . import providers, rag, semantic, tutor
from .routes import Course, DB, root, resources
from .planner import Name
from .retrieval import Hit, tokens

router = APIRouter(prefix="/api" + root)
ESCAPES = {
    "\\": r"\textbackslash{}",
    "^": r"\textasciicircum{}",
    "~": r"\textasciitilde{}",
    **{ch: "\\" + ch for ch in "&%$#_{}"},
}


def escape(text: str) -> str:
    return "".join(
        ESCAPES.get(ch, ch) for ch in " ".join(text.split()) if ch.isprintable()
    )


def citation(hit: Hit) -> str:
    location = f"p. {hit.page}"
    if hit.transcript:
        location = f"segment {hit.page}"
        if hit.start_seconds is not None:
            location += f", {hit.start_seconds:g} s"
    return escape(f"{hit.source}, {location} (document {hit.document_id})")


def formula_lines(text: str) -> list[str]:
    snippets = re.split(r"(?<=[.!?;])\s+|\n", text)
    return [s for s in snippets if any(sign in s for sign in ("=", "≈", "≤", "≥"))]


def worked_product(text: str) -> str | None:
    formulas = {
        "F=ma": ("mass", "kg", "acceleration", "m/s?", "N"),
        "V=IR": ("current", "A", "resistance", "?", "V"),
        "p=mv": ("mass", "kg", "velocity", "m/s", "kg m/s"),
        "P=VI": ("voltage", "V", "current", "A", "W"),
    }
    for equation, (first, unit1, second, unit2, result_unit) in formulas.items():
        pattern = (
            r"\b" + r"\s*".join(equation[:-1]) + r"\s*\*?\s*" + equation[-1] + r"\b"
        )
        if re.search(pattern, text):
            a, b = 3, 4
            return f"Illustrative inputs for {equation}. Take {first} {a} {unit1} and {second} {b} {unit2}. Substitution gives {equation[0]} = {a} ? {b} = {a*b} {result_unit}."
    return None


def render(
    topic: str, hits: list[Hit], mode: str, example: rag.Answer | None = None
) -> str:
    lines = [
        r"\documentclass[11pt]{article}",
        r"\usepackage{fontspec}",
        r"\begin{document}",
        r"\section*{" + escape(topic) + "}",
    ]
    count = 0
    if mode == "notes":
        lines.append(r"\subsection*{Key sentences}")
        terms = set(tokens(topic))
        for i, hit in enumerate(hits[:3], 1):
            sentences = re.split(r"(?<=[.!?])\s+", hit.text)
            sentence = max(
                sentences, key=lambda line: len(terms.intersection(tokens(line)))
            )
            lines.append(escape(f"[{i}] {sentence}") + r"\par")
    if mode == "examples" and example and example.status == "generated":
        lines.append(r"\subsection*{Generated examples (check calculations)}")
        for item in example.items:
            lines.append(escape(item.content + " " + (item.answer or "")) + r"\par")
            lines.append(
                escape("Sources " + ", ".join(str(i) for i in item.sources)) + r"\par"
            )
            count += 1
    lines.append(
        r"\subsection*{"
        + {
            "notes": "Revision extracts",
            "formulas": "Formula sheet",
            "examples": "Source examples",
        }[mode]
        + "}"
    )
    for i, hit in enumerate(hits, 1):
        if mode == "formulas":
            pieces = formula_lines(hit.text)
        elif mode == "examples" and not (example and example.status == "generated"):
            if worked := worked_product(hit.text):
                pieces = [worked, hit.text]
            else:
                pieces = (
                    [hit.text]
                    if re.search(r"\b(example|solution|worked)\b", hit.text, re.I)
                    else []
                )
        else:
            pieces = [hit.text]
        if not pieces:
            continue
        count += 1
        lines.append(r"\paragraph{" + str(i) + ". " + citation(hit) + "}")
        for piece in pieces:
            equation = piece.strip(" .;")
            if mode == "formulas" and re.fullmatch(
                r"[a-zA-Z0-9= +*/().-]{3,120}", equation
            ):
                lines.append(r"\[" + equation + r"\]")
            else:
                lines.append(escape(piece) + r"\par")
    if not count:
        raise HTTPException(422, "No matching material in the selected sources")
    return "\n".join(lines + [r"\end{document}", ""])


def compile_pdf(tex: str) -> bytes:
    executable = shutil.which("tectonic")
    if not executable or os.getenv("ENABLE_LOCAL_PDF") != "1":
        raise HTTPException(503, "Offline Tectonic compilation unavailable")
    with TemporaryDirectory() as folder:
        path = Path(folder) / "revision.tex"
        path.write_text(tex, encoding="utf8")
        try:
            subprocess.run(
                [executable, "--untrusted", "--only-cached", path.name],
                cwd=folder,
                timeout=20,
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                env={
                    k: v
                    for k, v in os.environ.items()
                    if k.upper()
                    in {
                        "PATH",
                        "SYSTEMROOT",
                        "TEMP",
                        "TMP",
                        "LOCALAPPDATA",
                        "APPDATA",
                        "USERPROFILE",
                        "HOME",
                    }
                },
            )
            return path.with_suffix(".pdf").read_bytes()
        except (OSError, subprocess.SubprocessError) as exc:
            raise HTTPException(
                503, "Compilation failed. Download the TeX source instead."
            ) from exc


@router.get(
    "/revision",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/x-tex": {"schema": {"type": "string"}},
                "application/pdf": {"schema": {"type": "string", "format": "binary"}},
            }
        }
    },
)
def export(
    c: Course,
    s: DB,
    topic: Name,
    mode: Literal["notes", "formulas", "examples"] = "notes",
    format: Literal["tex", "pdf"] = "tex",
    generate: bool = False,
) -> Response:
    query = rag.Ask(text=topic, k=6)
    hits = rag.context(semantic.configured(False, False), resources(s, c), query)
    if not hits:
        raise HTTPException(422, "No topic evidence")
    example = None
    if mode == "examples" and generate:
        example = rag.answer(
            query, hits, providers.select_provider(), tutor.TASKS[tutor.Mode.numerical]
        )
    tex = render(topic, hits, mode, example)
    return Response(
        content=compile_pdf(tex) if format == "pdf" else tex.encode(),
        media_type="application/pdf" if format == "pdf" else "application/x-tex",
        headers={
            "Content-Disposition": f'attachment; filename="revision.{format}"',
            "Cache-Control": "no-store",
        },
    )
