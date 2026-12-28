"""Local administrator command to assign an unowned legacy course."""

import argparse, os
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import db


def assign(s: Session, course_id: int, username: str) -> None:
    user = s.scalar(select(db.Account).filter_by(username=username.lower()))
    if not user or not s.get(db.Course, course_id):
        raise ValueError("Unknown user or course")
    if s.scalar(select(db.Ownership).filter_by(course_id=course_id)):
        raise ValueError("Course already assigned")
    s.add(db.Ownership(course_id=course_id, account_id=user.id))
    s.flush()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("course_id", type=int)
    parser.add_argument("username")
    args = parser.parse_args()
    factory = db.database(os.getenv("DATABASE_URL", "sqlite:///recovery.sqlite3"))
    with factory.begin() as session:
        assign(session, args.course_id, args.username)
