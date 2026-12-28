"""Vary only rates within each of the 320 synthetic windows."""

import csv, json
from statistics import mean
from .study import scenarios, METHODS, OUT, audit
from backend.solver import solve


def main() -> None:
    rows = []
    for case, (problem, _, _) in enumerate(scenarios()):
        for method in METHODS:
            for scale in [0.5, 1.0, 2.0]:
                topics = [
                    topic.model_copy(update={"rate": topic.rate * scale})
                    for topic in problem.topics
                ]
                changed = problem.model_copy(
                    update={"topics": topics, "method": method}
                )
                result = solve(changed)
                rows.append(
                    dict(
                        case=case,
                        method=method,
                        scale=scale,
                        utility=result.utility,
                        errors=audit(changed, result),
                    )
                )
    with (OUT / "sensitivity.csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    report = {
        method: {
            scale: mean(
                row["utility"]
                for row in rows
                if row["method"] == method and row["scale"] == scale
            )
            for scale in [0.5, 1.0, 2.0]
        }
        for method in METHODS
    }
    report["violations"] = sum(r["errors"] for r in rows)
    (OUT / "sensitivity.json").write_text(json.dumps(report, indent=2))
    print(report)


if __name__ == "__main__":
    main()
