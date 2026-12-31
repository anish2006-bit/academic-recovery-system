# Academic Recovery

**[Open the full-stack demo](https://academic-recovery-anish.onrender.com)** · **[Open the study planner](https://academic-recovery-anish.endlessmoth256.chatgpt.site)** · [Local setup](#local-setup) · [Algorithms](docs/algorithms.md) · [Evaluation](docs/evaluation.md)

You have three hours before an exam, six topics left and a missing prerequisite. Then you lose another half hour. What should you study next, and what can you leave for later?

Academic Recovery builds a study plan around those decisions. Enter the time you have, how much each topic matters and how well you know it. The planner shows the next 15-minute block, why it was chosen and which topics still need work.

## Why build this when I can ask ChatGPT or Gemini?

A chat assistant can explain a concept or suggest a timetable. The challenge is keeping that timetable useful as preparation changes. The planner applies the same rules each time, so I can change one input and see exactly how the schedule changes.

- **Compared with a calendar**, it checks prerequisites before assigning time. In the sample course, you can see which topics have to wait for earlier material.
- **Compared with a PDF chat tool**, the full app connects course documents, practice questions and mastery estimates to a study plan. You can review a topic, take a short quiz and plan again.
- **When you fall behind**, the app keeps the previous plan beside the revised one. You can see what moved and what no longer fits without rewriting a prompt.

The scheduler runs without a language model. The full local app can search your notes without sending them to a cloud provider.

## Try it in a minute

In the full-stack demo, choose **Baseline /api/plan Demo**. No sign-in is needed for this example.

1. Open the planner with the sample Classical Mechanics course. The initial 185 minutes fit 12 study blocks with 5 minutes left over.
2. Choose **Missed Time?** and keep the default 30 minutes. Replan to compare the original schedule with the 10 blocks that still fit.
3. Edit a topic’s weight, mastery or prerequisites and choose **Replan Now** to see what changes.

## Which version should I use?

| Version | Best suited for | What to expect |
| --- | --- | --- |
| [Study Planner](https://academic-recovery-anish.endlessmoth256.chatgpt.site) | Exploring scheduling and topic prioritization | Runs in the browser and resets on refresh |
| [Full-stack Demo](https://academic-recovery-anish.onrender.com) | Exploring the complete application workflow | Temporary accounts and sample files only. Data may disappear after restart |
| [Local Setup](#local-setup) | Personal coursework and optional AI models | Local storage and configurable model providers |

The standalone planner uses React and a browser implementation of the [Python scheduling algorithm](backend/planner.py). The hosted application runs React and FastAPI together. Cloud AI is disabled in the hosted demo, which may take a minute to wake up.

## How the planner works

The baseline planner picks one 15-minute block at a time. A topic becomes eligible when its prerequisites are ready. A mastery estimate of at least 80% or a completed time allocation marks a topic as ready. Among eligible topics, the planner favors high weight and low mastery, with diminishing returns for time already allocated.

The full application pairs React and TypeScript with FastAPI and SQLite. It supports course documents, prerequisite graphs, multiple-choice diagnostics, mastery tracking, schedule revisions and calendar exports. See the [architecture](docs/architecture.md) for how the services fit together.

## Benchmarks

| Experiment | Result | Scope |
| --- | --- | --- |
| [Scheduling](experiments/results/study.json) | 0 recorded constraint violations in 960 initial schedules | Equal, priority and marginal allocation on 320 synthetic scenarios |
| [Retrieval](experiments/results/retrieval.json) | Recall@3 of 0.750 for BM25, 1.000 for MiniLM and 0.833 for hybrid | 12 sample queries |
| [Windows OCR](experiments/results/ocr_academic.json) | 3 of 6 synthetic strings matched exactly | All three mathematical samples contained errors |

The scheduling experiment measures feasibility. It cannot establish optimality or learning gains. The retrieval sample is too small to rank models generally. Check mathematical expressions against the original page.

## Local setup

Follow the [Windows installation guide](docs/installation.md) first. With the advanced environment and frontend dependencies installed, run these commands from the repository root in PowerShell.

```powershell
.\start-advanced.cmd --check
.\start-advanced.cmd
```

Open `http://127.0.0.1:5173` on the computer running the app. Vite forwards API calls to port 8002. Restart existing services after changing environment variables. For backend-only work, `start.cmd` runs the baseline API on port 8000.

Cloud generation is off by default. Keep credentials in the backend. Only enter public material in the optional Gemini exercise form, which requires per-request consent. Course tutoring uses local evidence. See [provider setup](backend/PROVIDER_SETUP.md).

## Limits and optional features

- Mastery scores are estimates. The app has no validated automatic grading for written answers.
- Windows OCR can misread equations. Check formulas against the source PDF.
- Local speech transcription, dense retrieval and Ollama need separate model files. PDF exports need Tectonic and cached assets.
- Calendar exports are snapshots. Export again after replanning. The n8n templates need a delivery step for notifications.

## Development

The FastAPI service lives in [backend](backend/), the React interface in [frontend](frontend/) and reproducible benchmarks in [experiments](experiments/). See the [API guide](docs/api-guide.md) and [OpenAPI contract](openapi.json) for endpoints and authentication.

## Testing

Run the baseline backend suite from the repository root:

```powershell
.venv\Scripts\python.exe -m unittest discover -v
```

The advanced suite requires the advanced environment:

```powershell
.venv\advanced\Scripts\python.exe -m unittest discover -s backend -t . -v
```

Run frontend checks independently:

```powershell
cd frontend
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## Documentation

- [Architecture](docs/architecture.md)
- [Installation](docs/installation.md)
- [Algorithms](docs/algorithms.md)
- [Evaluation](docs/evaluation.md)
- [API guide](docs/api-guide.md)
