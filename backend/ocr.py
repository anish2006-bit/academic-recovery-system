import json, os, subprocess
from pathlib import Path
from fastapi import HTTPException


def recognize(
    pdf: Path, pages: list[int], *, long_edge: int = 2400
) -> dict[int, str | None]:
    if not pages:
        return {}
    if os.name != "nt":
        raise HTTPException(503, "Windows OCR is unavailable")
    executable = (
        Path(os.environ["SystemRoot"])
        / "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    command = [
        str(executable),
        "-NoProfile",
        "-NonInteractive",
        "-File",
        str(Path(__file__).with_name("windows_ocr.ps1")),
        "-PdfPath",
        str(pdf),
        "-LongEdge",
        str(long_edge),
        "-Pages",
        ",".join(map(str, pages)),
    ]
    try:
        process = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            check=True,
            timeout=90,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        data = json.loads(process.stdout)
        return {page: data[str(page)] for page in pages}
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(
            504,
            "Local OCR timed out on a batch of pages. Try splitting the PDF locally.",
        ) from exc
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.CalledProcessError,
    ) as exc:
        raise HTTPException(
            503,
            "Windows OCR failed. Check language packs and local script permissions.",
        ) from exc
