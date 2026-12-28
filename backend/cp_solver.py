from .solver import Problem, value
from .planner import BLOCK


def optimize(
    p: Problem, times: list[int]
) -> tuple[list[int] | None, str, float | None]:
    try:
        from ortools.sat.python import cp_model
    except ImportError:
        return None, "unavailable", None
    model = cp_model.CpModel()
    topics = p.topics
    x = [
        [model.new_bool_var(f"x{i}_{j}") for j in range(len(times))]
        for i in range(len(topics))
    ]
    index = {t.name: i for i, t in enumerate(topics)}
    for column in zip(*x):
        model.add_at_most_one(column)
    scores = []
    for i, t in enumerate(topics):
        cap = (
            min(len(times), t.minutes // BLOCK)
            if t.available and t.mastery < 0.8
            else 0
        )
        options = [model.new_bool_var(f"n{i}_{n}") for n in range(cap + 1)]
        model.add_exactly_one(options)
        model.add(sum(x[i]) == sum(n * b for n, b in enumerate(options)))
        scores.extend(
            round(1_000_000 * value(p, t, n)) * b for n, b in enumerate(options)
        )
        for j, start in enumerate(times):
            if start + BLOCK > t.deadline:
                model.add(x[i][j] == 0)
            for name in t.requires:
                k = index[name]
                if topics[k].mastery < 0.8:
                    model.add(
                        sum(x[k][:j]) >= topics[k].minutes // BLOCK
                    ).only_enforce_if(x[i][j])
    model.maximize(sum(scores))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = p.seconds
    solver.parameters.num_search_workers = 1
    status = solver.solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None, solver.status_name(status), None
    gap = abs(solver.best_objective_bound - solver.objective_value) / max(
        1, abs(solver.objective_value)
    )
    return (
        [
            i
            for j in range(len(times))
            for i in range(len(topics))
            if solver.value(x[i][j])
        ],
        solver.status_name(status),
        gap,
    )
