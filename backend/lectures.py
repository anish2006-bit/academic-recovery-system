import html, json, os, re
from hashlib import sha256
from urllib.parse import urlsplit, parse_qs
from typing import NamedTuple
import httpx
from fastapi import APIRouter, Body, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import db, semantic
from .planner import Name
from .routes import Course, DB, DocumentView, root, view, resources
from .retrieval import Hit

router = APIRouter(prefix="/api" + root + "/lectures", tags=["Lectures"])
STAMP = r"(?:(?:\d{1,3}):)?[0-5]?\d:[0-5]\d(?:[.,]\d{1,3})?"


class YouTubeReference(NamedTuple):
    video_id: str
    start_seconds: float | None


class Segment(BaseModel):
    text: str = Field(min_length=1, max_length=10000, pattern=r"\S")
    start_seconds: float | None = Field(None, ge=0, le=360000)
    end_seconds: float | None = Field(None, ge=0, le=360000)

    @model_validator(mode="after")
    def ordered(self):
        if self.end_seconds is not None and (
            self.start_seconds is None or self.end_seconds <= self.start_seconds
        ):
            raise ValueError("Invalid cue interval")
        return self


def youtube_id(url: str) -> YouTubeReference:
    parsed = urlsplit(url)
    parts = parsed.path.strip("/").split("/")
    candidate = ""
    if parsed.scheme == "https" and parsed.netloc in {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
    }:
        if parsed.netloc == "youtu.be" and len(parts) == 1:
            candidate = parts[0]
        elif parsed.path == "/watch":
            candidate = parse_qs(parsed.query).get("v", [""])[0]
        elif len(parts) == 2 and parts[0] in ("embed", "live", "shorts"):
            candidate = parts[1]
    if not re.fullmatch(r"[a-zA-Z0-9_-]{11}", candidate):
        raise HTTPException(422, "Use an HTTPS YouTube lecture URL")
    raw_start = parse_qs(parsed.query).get("t", [None])[0]
    start = youtube_timestamp(raw_start) if raw_start else None
    return YouTubeReference(candidate, start)


def youtube_timestamp(value: str) -> float | None:
    if re.fullmatch(r"\d+(?:\.\d+)?s?", value):
        return float(value.removesuffix("s"))
    if re.fullmatch(r"\d{1,3}:\d{1,2}(?::\d{1,2})?", value):
        return seconds(value)
    if re.fullmatch(r"(?:\d+h)?(?:\d+m)?(?:\d+s)?", value) and value:
        parts = {unit: int(number) for number, unit in re.findall(r"(\d+)([hms])", value)}
        if "".join(f"{number}{unit}" for unit, number in sorted(parts.items())):
            return float(parts.get("h", 0) * 3600 + parts.get("m", 0) * 60 + parts.get("s", 0))
    raise HTTPException(422, "Invalid YouTube start time")


def seconds(stamp: str) -> float:
    total = 0.0
    for part in stamp.replace(",", ".").split(":"):
        total = total * 60 + float(part)
    return round(total, 3)


def parse_transcript(text: str) -> list[Segment]:
    if len(text) > 2_000_000:
        raise HTTPException(413, "Transcript exceeds two million characters")
    segments = []
    text = text.lstrip("\ufeff").replace("\r", "").strip()
    cue_pattern = re.compile(
        rf"^[ \t]*({STAMP})[ \t]+-->[ \t]+({STAMP})(?:[ \t]+.*)?$",
        re.M,
    )
    if cue_pattern.search(text):
        for block in re.split(r"\n[ \t]*\n", text):
            cue = cue_pattern.search(block)
            if not cue:
                continue
            start, end = cue.groups()
            words = block[cue.end() :].strip()
            clean = html.unescape(re.sub("<[^>]*>", "", words)).strip()
            if clean:
                segments.append(
                    Segment(
                        start_seconds=seconds(start),
                        end_seconds=seconds(end),
                        text=clean,
                    )
                )
    else:
        for line in text.splitlines():
            if not line.strip():
                continue
            match = re.fullmatch(rf"[\[(]?({STAMP})[\])]?[\s]+(.+)", line.strip())
            segments.append(
                Segment(start_seconds=seconds(match[1]), text=match[2])
                if match
                else Segment(text=line.strip())
            )
    return segments


def store(
    s: Session,
    c: int,
    source: str,
    segments: list[Segment],
    video: str | None = None,
    offset_seconds: float | None = None,
) -> DocumentView:
    if not segments or len(segments) > 10000:
        raise ValueError("Provide between 1 and 10000 transcript segments")
    previous = 0
    chunks = []
    for i, segment in enumerate(segments, 1):
        if segment.start_seconds is not None:
            if segment.start_seconds < previous:
                raise ValueError("Use chronological timestamps")
            previous = segment.start_seconds
        words = segment.text.split()
        for start in range(0, len(words), 160):
            chunks.append(
                dict(
                    page=i,
                    start=start,
                    text=" ".join(words[start : start + 180]),
                    start_seconds=(
                        offset_seconds
                        if i == 1
                        and segment.start_seconds is None
                        and offset_seconds is not None
                        else segment.start_seconds
                    ),
                    end_seconds=segment.end_seconds,
                    video_id=video,
                    transcript=True,
                )
            )
            if start + 180 >= len(words):
                break
    data = json.dumps(
        [video, [row.model_dump() for row in segments]], ensure_ascii=False
    )
    digest = sha256(("transcript:" + data).encode()).hexdigest()
    existing = s.scalar(select(db.Document).filter_by(course_id=c, digest=digest))
    if existing:
        return view(existing, True)
    doc = db.Document(
        course_id=c,
        digest=digest,
        kind="notes",
        source=source,
        pages=[seg.text for seg in segments],
        chunks=chunks,
    )
    s.add(doc)
    s.flush()
    return view(doc)


@router.post("/transcript")
def upload(
    c: Course,
    s: DB,
    source: Name,
    text: str = Body(media_type="text/plain"),
    url: str | None = Query(None, max_length=500),
) -> DocumentView:
    link = youtube_id(url) if url else None
    return store(
        s,
        c,
        source,
        parse_transcript(text),
        link.video_id if link else None,
        link.start_seconds if link else None,
    )


def fetch_caption(video: str, token: str, language: str) -> str:
    endpoint = "https://www.googleapis.com/youtube/v3/captions"
    try:
        with httpx.Client(
            headers={"Authorization": "Bearer " + token},
            timeout=12,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            listing = client.get(endpoint, params=dict(part="snippet", videoId=video))
            listing.raise_for_status()
            track = next(
                row
                for row in listing.json()["items"]
                if row["snippet"]["language"] == language
                and row["snippet"]["videoId"] == video
            )
            if not re.fullmatch(r"[\w-]+", track["id"]):
                raise ValueError
            response = client.get(endpoint + "/" + track["id"], params={"tfmt": "vtt"})
            response.raise_for_status()
            return response.text
    except (httpx.HTTPError, KeyError, TypeError, ValueError, StopIteration):
        raise HTTPException(
            422, "No authorized captions available. Upload a transcript instead."
        ) from None


class YouTube(BaseModel):
    url: str = Field(max_length=500)
    source: Name
    language: str = Field("en", pattern=r"^[a-zA-Z-]{2,15}$")


@router.post("/youtube")
def youtube(c: Course, s: DB, body: YouTube) -> DocumentView:
    link = youtube_id(body.url)
    token = os.getenv("YOUTUBE_CAPTION_TOKEN")
    if not token or os.getenv("YOUTUBE_ACCOUNT_ID") != str(s.info["account_id"]):
        raise HTTPException(503, "Caption access unavailable. Use a manual transcript.")
    return store(
        s,
        c,
        body.source,
        parse_transcript(fetch_caption(link.video_id, token, body.language)),
        link.video_id,
        link.start_seconds,
    )


@router.get("/recommend")
def recommend(
    c: Course, s: DB, topic: Name, k: int = Query(5, ge=1, le=20)
) -> list[Hit]:
    docs = [d for d in resources(s, c) if d.chunks and d.chunks[0].get("transcript")]
    return semantic.configured(False, False).search(
        docs, semantic.Query(text=topic, k=k)
    )
