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
