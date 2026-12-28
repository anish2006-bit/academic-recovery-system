from functools import lru_cache
from pathlib import Path
from tempfile import SpooledTemporaryFile
from threading import Lock
from typing import BinaryIO
import os
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from .lectures import Segment, store
from .routes import root, Course, DB, DocumentView
from .planner import Name

router = APIRouter(prefix="/api" + root + "/lectures", tags=["Lectures"])
MAX_BYTES = 100 * 1024 * 1024
busy = Lock()


@lru_cache(maxsize=1)
def local_model(directory: str):
    from faster_whisper import WhisperModel

    return WhisperModel(
        directory,
        device="cpu",
        compute_type="int8",
        cpu_threads=4,
        local_files_only=True,
    )


def transcribe(stream: BinaryIO) -> list[Segment]:
    directory = os.getenv("WHISPER_MODEL_DIR")
    if not directory or not all(
        Path(directory, name).is_file()
        for name in ("model.bin", "tokenizer.json", "config.json")
    ):
        raise HTTPException(503, "Set WHISPER_MODEL_DIR to a local CTranslate2 model")
    if not busy.acquire(blocking=False):
        raise HTTPException(429, "A recording is already being transcribed")
    try:
        try:
            model = local_model(directory)
        except (ImportError, RuntimeError, OSError, ValueError) as exc:
            raise HTTPException(
                503, "Faster-Whisper runtime or local weights unavailable"
            ) from exc
        segments, info = model.transcribe(stream, beam_size=1, vad_filter=True)
        if info.duration > 10800:
            raise HTTPException(413, "Recording exceeds three hours")
        return [
            Segment(start_seconds=seg.start, end_seconds=seg.end, text=seg.text.strip())
            for seg in segments
            if seg.text.strip()
        ]
    except (ValueError, RuntimeError, OSError) as exc:
        raise HTTPException(422, "Unable to transcribe recording") from exc
    finally:
        busy.release()


@router.post(
    "/recording",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/octet-stream": {
                    "schema": {"type": "string", "format": "binary"}
                }
            },
        }
    },
)
async def upload_recording(
    request: Request, c: Course, s: DB, source: Name
) -> DocumentView:
    with SpooledTemporaryFile(max_size=4 * 1024 * 1024) as stream:
        async for data in request.stream():
            if stream.tell() + len(data) > MAX_BYTES:
                raise HTTPException(413, "Recording exceeds 100 MiB")
            stream.write(data)
        if not stream.tell():
            raise HTTPException(422, "Empty recording")
        stream.seek(0)
        segments = await run_in_threadpool(transcribe, stream)
    return await run_in_threadpool(store, s, c, source, segments)
