from unittest import TestCase
from . import db
from .workflow import Action, run


class WorkflowTests(TestCase):
    def setUp(self):
        factory = db.database("sqlite://")
        self.addCleanup(factory.kw["bind"].dispose)
        self.s = factory()
        self.addCleanup(self.s.close)
        self.s.add(db.Course(name="Math"))
        self.s.flush()
        self.s.add(db.Topic(name="A", course_id=1, requires=[]))
        self.s.commit()
        self.lesson = dict(student="s", topic="A", text="quiz me")

    def test_route(self):
        for native in [False, True]:
            result = run(self.s, 1, Action(lesson=self.lesson), native=native)
            self.assertEqual(result.log, ["route", "inspect", "quiz"])
            self.assertEqual(result.teaching.response.status, "insufficient")
            self.assertEqual(result.review, ["A"])

    def test_limit(self):
        action = Action(
            lesson=self.lesson,
            intent="assess",
            assessment=dict(student="s", topic="A", correct=True),
            max_steps=2,
        )
        self.assertEqual(run(self.s, 1, action).status, "limit")
        self.assertFalse(self.s.query(db.Attempt).count())
        action.max_steps = 5
        self.assertEqual(run(self.s, 1, action).estimate.correct, 1)

    def test_plan_and_recovery(self):
        action = Action(
            lesson=self.lesson,
            intent="plan",
            plan=dict(
                student="s",
                available_minutes=30,
                topics=[dict(name="A", mastery=0, minutes=15, weight=1)],
            ),
        )
        plan = run(self.s, 1, action).change
        report = Action(
            lesson=self.lesson,
            intent="recover",
            plan_id=plan.plan_id,
            report=dict(session_id=plan.after[0].id, status="missed"),
        )
        self.assertEqual(run(self.s, 1, report).change.remaining, 15)
        with self.assertRaises(ValueError):
            Action(lesson=self.lesson, intent="recover")
