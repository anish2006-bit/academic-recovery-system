from unittest import TestCase
from .solver import Problem, solve


class SolverTests(TestCase):
    def setUp(self):
        self.p = Problem(
            available_minutes=50,
            method="exact",
            revision=15,
            continuous=30,
            topics=[
                dict(
                    name=n,
                    weight=w,
                    mastery=0,
                    minutes=15,
                    deadline=deadline,
                    requires=req,
                )
                for n, w, deadline, req in [
                    ("A", 2, 30, []),
                    ("B", 1, 15, []),
                    ("C", 10, 30, ["B"]),
                ]
            ],
        )

    def test_chain(self):
        r = solve(self.p)
        self.assertEqual([s.topic for s in r.study], ["B", "C"])
        self.assertEqual(r.revision_starts, [35])
        for method in ["marginal", "equal", "priority"]:
            self.assertLess(
                solve(self.p.model_copy(update={"method": method})).utility, r.utility
            )

    def test_cp(self):
        cp = solve(self.p.model_copy(update={"method": "cp"}))
        if cp.status == "unavailable":
            self.skipTest("Optional OR-Tools")
        self.assertAlmostEqual(cp.utility, solve(self.p).utility, places=5)
        self.assertEqual(cp.gap, 0)

    def test_penalty_and_loss(self):
        self.p.previous = {"A": 15}
        self.p.penalty = 10
        self.assertEqual(solve(self.p).study[0].topic, "A")
        self.p.available_minutes = 10
        self.assertEqual(solve(self.p).status, "infeasible")

    def test_rate_changes_choice(self):
        from .optimization import Window, allocate
        from .planner import schedule

        w = Window(
            available_minutes=15,
            topics=[
                dict(name="A", minutes=15, weight=1, mastery=0, rate=0.001),
                dict(name="B", minutes=60, weight=1, mastery=0, rate=0.1),
            ],
        )
        self.assertNotEqual(
            schedule(w).sessions[0].topic, allocate(w).sessions[0].topic
        )
