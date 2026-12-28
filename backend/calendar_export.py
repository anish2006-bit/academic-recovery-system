from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Response
from pydantic import AwareDatetime, BaseModel
from sqlalchemy import select
from . import db, recovery
from .routes import DB, find_plan, course_id

router = APIRouter(prefix="/api/plans/{plan_id}")


class Event(BaseModel):
    uid: str
    title: str
    kind: str
    status: str
    start: datetime
    end: datetime


class Agenda(BaseModel):
    sequence: int
    events: list[Event]


def schedule(s: DB, plan_id: int, start_at: AwareDatetime) -> Agenda:
    plan = find_plan(s, plan_id)
    course_id(plan.course_id, s)
    origin = start_at.astimezone(timezone.utc)
    events = {}

    def add(
        key: str, title: str, kind: str, status: str, start: datetime, minutes: int
    ) -> None:
        uid = f"study-{plan_id}-{key}@academic-recovery.local"
        events[uid] = Event(
            uid=uid,
            title=title,
            kind=kind,
            status=status,
            start=start,
            end=start + timedelta(minutes=minutes),
        )

    for row in s.scalars(select(db.StudySession).filter_by(plan_id=plan_id)):
        add(
            str(row.id),
            row.topic,
            "study",
            row.status,
            origin + timedelta(minutes=row.start),
            row.minutes,
        )
    settings = recovery.Create(**plan.settings)
    history = list(
        s.scalars(
            select(db.Revision).filter_by(plan_id=plan_id).order_by(db.Revision.id)
        )
    )
    for revision in history:
        change = recovery.Change(**revision.change)
        for left, right in zip(change.after, change.after[1:]):
            begin = left.start + left.minutes
            if right.start > begin:
                status = "pending" if revision == history[-1] else "superseded"
                add(
                    f"break-{left.id}",
                    "Study break",
                    "break",
                    status,
                    origin + timedelta(minutes=begin),
                    right.start - begin,
                )
        if (
            settings.break_minutes
            and change.completed
            and change.after
            and change.event
            and change.event.status == "completed"
        ):
            last = change.completed[-1]
            status = "pending" if revision == history[-1] else "superseded"
            add(
                f"break-{last.id}",
                "Study break",
                "break",
                status,
                origin + timedelta(minutes=change.elapsed),
                settings.break_minutes,
            )
    reserve = min(settings.revision_minutes, settings.available_minutes - plan.elapsed)
    if reserve:
        add(
            "revision",
            "Revision",
            "revision",
            "pending",
            origin + timedelta(minutes=settings.available_minutes - reserve),
            reserve,
        )
    elif settings.revision_minutes:
        add(
            "revision",
            "Revision",
            "revision",
            "superseded",
            origin + timedelta(minutes=settings.available_minutes),
            0,
        )
    goals = s.scalar(select(db.CourseSettings).filter_by(course_id=plan.course_id))
    if goals and goals.exam_at:
        exam = datetime.fromisoformat(goals.exam_at).astimezone(timezone.utc)
        add("exam", "Examination deadline", "exam", "pending", exam, 0)
    return Agenda(
        sequence=plan.version,
        events=sorted(events.values(), key=lambda e: (e.start, e.uid)),
    )


@router.get("/agenda")
def agenda(plan_id: int, start_at: AwareDatetime, s: DB) -> Agenda:
    return schedule(s, plan_id, start_at)


def stamp(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def fold(line: str) -> str:
    parts = []
    size = 0
    for char in line:
        width = len(char.encode())
        if size + width > 75:
            parts.append("\r\n ")
            size = 1
        parts.append(char)
        size += width
    return "".join(parts)


def calendar(data: Agenda) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Academic Recovery//Study Plan//EN",
        "CALSCALE:GREGORIAN",
    ]
    now = stamp(datetime.now(timezone.utc))
    for event in data.events:
        title = (
            " ".join(event.title.split())
            .replace("\\", "\\\\")
            .replace(",", "\\,")
            .replace(";", "\\;")
        )
        status = (
            "CANCELLED" if event.status in ("missed", "superseded") else "CONFIRMED"
        )
        lines.extend(
            [
                "BEGIN:VEVENT",
                "UID:" + event.uid,
                "DTSTAMP:" + now,
                f"SEQUENCE:{data.sequence}",
                "DTSTART:" + stamp(event.start),
            ]
        )
        if event.end > event.start:
            lines.append("DTEND:" + stamp(event.end))
        lines.extend(["SUMMARY:" + title, "STATUS:" + status, "END:VEVENT"])
    return "\r\n".join(map(fold, lines + ["END:VCALENDAR", ""]))


@router.get(
    "/calendar.ics",
    response_class=Response,
    responses={200: {"content": {"text/calendar": {"schema": {"type": "string"}}}}},
)
def download(plan_id: int, start_at: AwareDatetime, s: DB) -> Response:
    return Response(
        calendar(schedule(s, plan_id, start_at)),
        media_type="text/calendar",
        headers={
            "Content-Disposition": f'attachment; filename="plan-{plan_id}.ics"',
            "Cache-Control": "no-store",
        },
    )
