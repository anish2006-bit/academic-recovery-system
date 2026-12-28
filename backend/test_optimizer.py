from unittest import TestCase
from .optimization import Window, allocate


class Optimizer(TestCase):
    def test_constraints(self):
        for method in ("equal", "priority", "marginal", "dp"):
            topics = [dict(name=n, weight=1, mastery=0, minutes=15) for n in "ABCDE"]
            topics[0]["requires"] = ["B"]
            topics[2]["available"] = False
            topics[3]["mastery"] = 0.8
            topics[4]["deadline"] = 10
            for budget, count in [(0, 0), (19, 0), (39, 1), (40, 2)]:
                plan = allocate(
                    Window(
                        algorithm=method,
                        topics=topics,
                        available_minutes=budget,
                        break_minutes=5,
                        revision_minutes=5,
                    )
                )
                self.assertEqual([s.topic for s in plan.sessions], list("BA")[:count])
                if count == 2:
                    self.assertEqual(plan.sessions[-1].start, 20)

    def test_dp_chain(self):
        topics = [
            dict(name=n, weight=w, mastery=0, minutes=15)
            for n, w in zip("ABC", [2, 1, 100])
        ]
        topics[2]["requires"] = ["B"]
        w = Window(algorithm="dp", topics=topics, available_minutes=30)
        self.assertEqual([s.topic for s in allocate(w).sessions], ["B", "C"])

    def test_audit(self):
        from experiments.benchmark import audit, solve, sample, METHODS
        from random import Random
        from .optimization import Slot

        w = sample(Random(2026))
        for method in METHODS:
            self.assertEqual(audit(w, solve(w, method, 15), 15)[2], 0)
        self.assertGreater(audit(w, [Slot(topic="1", start=180, minutes=13)])[2], 0)

    def test_penalty(self):
        w = Window(
            available_minutes=15,
            topics=[
                dict(name=n, weight=i, minutes=15, mastery=0)
                for i, n in enumerate("AB", 1)
            ],
            penalty=5,
        )
        self.assertEqual(allocate(w, previous={"A": 15}).sessions[0].topic, "A")
        w.algorithm = "dp"
        self.assertEqual(allocate(w, previous={"A": 15}).sessions[0].topic, "A")
