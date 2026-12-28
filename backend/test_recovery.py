from unittest import TestCase
from . import db
from .recovery import Create, Report, create, revise


class Recovery(TestCase):
    def test_missed(self):
        factory = db.database("sqlite://")
        self.addCleanup(factory.kw["bind"].dispose)
        with factory.begin() as s:
            course = db.Course(name="Math")
            s.add(course)
            s.flush()
            initial = create(
                s,
                course.id,
                Create(
                    student="A",
                    available_minutes=45,
                    topics=[
                        dict(name=n, weight=1, mastery=0, minutes=15) for n in "AB"
                    ],
                ),
            )
            plan = s.get(db.StudyPlan, initial.plan_id)
            event = Report(session_id=initial.after[0].id, status="completed")
            second = revise(s, plan, event)
            with self.assertRaises(ValueError):
                revise(s, plan, event)
            last = revise(
                s, plan, Report(session_id=second.after[0].id, status="missed")
            )
            self.assertEqual(last.remaining, 15)
            self.assertEqual(last.completed, second.completed)
            self.assertEqual(last.after[0].topic, "B")
            self.assertEqual(s.query(db.Mastery).count(), 0)
            self.assertEqual(s.query(db.Revision).filter_by(plan_id=plan.id).count(), 3)
