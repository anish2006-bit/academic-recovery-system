import base64, json, os, subprocess
from pathlib import Path
from fastapi import HTTPException


def recognize(pdf: bytes, pages: list[int]) -> dict[int, str]:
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
        "-Pages",
        ",".join(map(str, pages)),
    ]
    try:
        process = subprocess.run(
            command,
            input=base64.b64encode(pdf),
            capture_output=True,
            check=True,
            timeout=90,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        data = json.loads(process.stdout)
        return {page: data[str(page)] for page in pages}
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(504, "Local OCR timed out") from exc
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
