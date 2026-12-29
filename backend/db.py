import os
from pathlib import Path
from collections.abc import Iterator
from functools import lru_cache
from sqlalchemy import JSON, ForeignKey, UniqueConstraint, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker


class Base(DeclarativeBase):
    id: Mapped[int] = mapped_column(primary_key=True)


class Course(Base):
    __tablename__ = "courses"
    name: Mapped[str]


class CourseItem:
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), index=True)


class CourseSettings(CourseItem, Base):
    __tablename__ = "course_settings"
    __table_args__ = (UniqueConstraint("course_id"),)
    exam_at: Mapped[str | None]
    daily_minutes: Mapped[int | None]


class Document(CourseItem, Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("course_id", "digest"),)
    digest: Mapped[str]
    source: Mapped[str]
    kind: Mapped[str]
    year: Mapped[int | None]
    pages: Mapped[list] = mapped_column(JSON)
    chunks: Mapped[list] = mapped_column(JSON)


class Topic(CourseItem, Base):
    __tablename__ = "topics"
    __table_args__ = (UniqueConstraint("course_id", "name"),)
    name: Mapped[str]
    requires: Mapped[list] = mapped_column(JSON)


class StudentTopic:
    student: Mapped[str]
    topic_id: Mapped[int] = mapped_column(ForeignKey("topics.id"))


class Mastery(StudentTopic, Base):
    __tablename__ = "mastery"
    __table_args__ = (UniqueConstraint("student", "topic_id"),)
    correct: Mapped[int]
    incorrect: Mapped[int]
    knowledge: Mapped[float]
    parameters: Mapped[dict] = mapped_column(JSON)


class Attempt(StudentTopic, Base):
    __tablename__ = "attempts"
    correct: Mapped[bool]
    diagnostic: Mapped[bool]
    snapshot: Mapped[dict] = mapped_column(JSON)


class StudyPlan(CourseItem, Base):
    __tablename__ = "plans"
    student: Mapped[str]
    settings: Mapped[dict] = mapped_column(JSON)
    elapsed: Mapped[int]
    version: Mapped[int] = mapped_column()
    __mapper_args__ = {"version_id_col": version}


class StudySession(Base):
    __tablename__ = "sessions"
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"), index=True)
    topic: Mapped[str]
    start: Mapped[int]
    minutes: Mapped[int]
    status: Mapped[str]


class Revision(Base):
    __tablename__ = "revisions"
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"), index=True)
    change: Mapped[dict] = mapped_column(JSON)


def database(url: str) -> sessionmaker[Session]:
    engine = create_engine(url)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    return sessionmaker(engine, expire_on_commit=False)


configured_database = lru_cache(maxsize=4)(database)


def database_url() -> str:
    default = Path(__file__).resolve().parents[1] / "recovery.sqlite3"
    return os.getenv("DATABASE_URL") or "sqlite:///" + default.as_posix()


def session() -> Iterator[Session]:
    factory = configured_database(database_url())
    with factory.begin() as db:
        yield db


class Diagnostic(Base):
    __tablename__ = "diagnostics"
    topic_id: Mapped[int] = mapped_column(ForeignKey("topics.id"), index=True)
    text: Mapped[str]
    choices: Mapped[list] = mapped_column(JSON)
    correct_index: Mapped[int]
    rubric: Mapped[str | None]


class Response(Base):
    __tablename__ = "diagnostic_responses"
    question_id: Mapped[int] = mapped_column(ForeignKey("diagnostics.id"), index=True)
    student: Mapped[str]
    choice: Mapped[int]
    correct: Mapped[bool]


class Reason(Base):
    __tablename__ = "edge_reasons"
    __table_args__ = (UniqueConstraint("topic_id", "parent_id"),)
    topic_id: Mapped[int] = mapped_column(ForeignKey("topics.id"))
    parent_id: Mapped[int] = mapped_column(ForeignKey("topics.id"))
    note: Mapped[str]


class Account(Base):
    __tablename__ = "accounts"
    username: Mapped[str] = mapped_column(unique=True)
    salt: Mapped[bytes]
    digest: Mapped[bytes]
    iterations: Mapped[int]


class Login(Base):
    __tablename__ = "logins"
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    digest: Mapped[bytes] = mapped_column(unique=True)
    expires: Mapped[int]


class Ownership(CourseItem, Base):
    __tablename__ = "course_owners"
    __table_args__ = (UniqueConstraint("course_id"),)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)


class RememberedSession(Base):
    """One rotating browser grant, separate from ordinary API bearer credentials."""

    __tablename__ = "remembered_sessions"
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    login_id: Mapped[int | None] = mapped_column(
        ForeignKey("logins.id", ondelete="SET NULL"), unique=True
    )
    digest: Mapped[bytes] = mapped_column(unique=True)
    expires: Mapped[int]


class PageRepair(Base):
    """Optional local replacement, distinct from the original extraction."""

    __tablename__ = "page_repairs"
    __table_args__ = (UniqueConstraint("document_id", "page"),)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    page: Mapped[int]
    text: Mapped[str]
    method: Mapped[str]
