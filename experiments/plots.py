from pathlib import Path
from statistics import mean


def plots(folder: Path, rows: list[dict], methods: list[str]) -> None:
    for field, axis, title, unit in [
        ("utility", None, "Initial utility", "weighted utility"),
        ("recovered", None, "Utility after time loss", "weighted utility"),
        ("ms", "n", "Runtime by topic count", "milliseconds"),
        ("utility", "budget", "Utility by budget", "minutes available"),
        ("recovered", "loss", "Sensitivity to time loss", "percent lost"),
        ("gap_pct", None, "Gap to exhaustive search", "percent of positive optimum"),
        ("utility", "rate", "Learning rate sensitivity", "base rate per minute"),
    ]:
        groups = sorted({r[axis] for r in rows}) if axis else ["All"]
        data = [
            [
                mean(
                    r[field]
                    for r in rows
                    if r["method"] == m
                    and (not axis or r[axis] == group)
                    and r[field] is not None
                )
                for m in methods
            ]
            for group in groups
        ]
        peak = max(map(max, data)) or 1
        svg = [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 450" font-family="Arial" fill="#16324a"><rect width="840" height="450" fill="white"/>',
            f'<text x="32" y="38" font-size="24" font-weight="bold">{title}</text>',
            f'<text x="32" y="68">Synthetic means · {unit}</text>',
        ]
        colors = ["#4361aa", "#ba5221", "#04786b"]
        for i, m in enumerate(methods):
            svg.append(
                f'<text x="{410+130*i}" y="68" fill="{colors[i]}" font-weight="bold">{m}</text>'
            )
        for i in range(5):
            y = 380 - 65 * i
            svg.append(
                f'<path d="M72 {y}H820" stroke="#ccd6df"/><text x="65" y="{y+5}" text-anchor="end">{peak*i/4:.2f}</text>'
            )
        width = 740 / len(groups)
        for j, group in enumerate(groups):
            center = 76 + width * (j + 0.5)
            svg.append(
                f'<text x="{center}" y="413" text-anchor="middle">{group}</text>'
            )
            for i, v in enumerate(data[j]):
                x = center + (i - 1) * width * 0.29
                h = 260 * v / peak
                svg.append(
                    f'<rect x="{x-width*.13}" y="{380-h}" width="{width*.26}" height="{h}" fill="{colors[i]}"/><text x="{x}" y="{372-h}" font-size="13" text-anchor="middle">{v:.2f}</text>'
                )
        (folder / f"{field}_{axis or 'all'}.svg").write_text(
            "\n".join(svg + ["</svg>"]), encoding="utf8"
        )
