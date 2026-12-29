# Academic Recovery

Academic Recovery is a local-first study planning and academic support application. It combines a FastAPI backend, a React and TypeScript frontend, SQLite persistence, prerequisite graphs, document retrieval, mastery estimates, schedule optimization, and optional local or cloud-assisted features.

## Repository layout

- `backend/`: FastAPI application and Python services.
- `frontend/`: React 19, TypeScript, Vite, Tailwind CSS, and Vitest application.
- `experiments/`: reproducible synthetic benchmarks and result artifacts.
- `docs/`: architecture, installation, algorithm, evaluation, and API documentation.
- `openapi.json`: generated API contract for the current backend.
- `recovery.sqlite3`: local SQLite database created at runtime and excluded from Git.

## Current status

| Area | Status |
|---|---|
| Stateless study planner | Completed |
| Windows PDF text extraction | Completed |
| Optional Windows OCR | Optional on Windows. Check equations visually |
| Account registration and bearer login | Completed for the local application |
| Course, document, graph, plan, and mastery persistence | Completed |
| Equal, priority, marginal, and DP allocation | Completed; experimental |
| Exact and CP-SAT scheduling | Implemented with limits |
| Adaptive recovery from missed sessions | Implemented |
| BKT and Beta mastery estimates | Implemented; BKT not independently calibrated |
| BM25 and optional local dense/hybrid retrieval | Completed or optional |
| Multiple-choice diagnostics | Completed |
| Lecture transcripts and YouTube transcript ingestion | Implemented; live caption access requires authorization |
| Audio and video transcription | Optional Faster-Whisper with preinstalled local weights |
| Revision notes and formula sheets | TeX downloads. PDF requires enabled offline Tectonic and cached assets |
| Calendar | ICS snapshots and versioned agendas. Re-export after recovery |
| Local n8n reminder workflows | Inactive local report templates. Notifications require a delivery node |
| Public AI tutoring | Gemini for manually supplied public exercises with per-request consent |
| Private local Ollama or local retrieval generation | Optional and environment-dependent |
| Equation-to-LaTeX recognition | Unavailable |
| Free-response grading and outcome calibration | No validated automatic free-response grading or outcome calibration |
| Production identity, MFA, and administrative roles | Planned |

## Measured results

The [scheduler simulation](experiments/results/study.json) ran equal, priority
and marginal allocation on the same 320 synthetic scenarios. The 960 initial
schedules had zero recorded constraint violations. This measures feasibility.
It does not establish global optimality or improved student outcomes.

In the [12-query retrieval sample](experiments/results/retrieval.json),
Recall@3 was 0.750 for BM25, 1.000 for dense MiniLM and 0.833 for hybrid.
[Windows OCR](experiments/results/ocr_academic.json) matched three of six
synthetic strings exactly. All three mathematical samples contained errors.

## Quick start on Windows

For a new checkout follow [installation](docs/installation.md) first.
With the advanced environment (tested on Python 3.13.5) and frontend
dependencies installed, run from the repository root in PowerShell.

```powershell
.\start-advanced.cmd --check
.\start-advanced.cmd
```

Open http://127.0.0.1:5173. Vite proxies API requests to 127.0.0.1:8002.
The launcher reuses compatible running services. It does not reinstall
dependencies or reload settings in an existing process. The separate
`start.cmd` bootstraps the baseline API on port 8000 for backend-only work.

## Public Gemini exercises

Cloud generation defaults to off. Keep the key exclusively in the backend.
For a confirmed free-tier project with billing disabled, follow
[provider setup](backend/PROVIDER_SETUP.md) and restart the API on port 8002.
Existing process variables take precedence over `backend/.env`. Missing
provider, model, key or either opt-in flag can produce `unavailable`.

Only the public exercise form can send the entered question and passage
to Gemini after consent. Never enter private material there. Course tutoring
uses local evidence and cannot fall back to Gemini.

## API overview

- `POST /api/plan`: stateless greedy 15-minute study plan.
- `POST /api/pages`: stateless PDF text extraction.
- `/api/auth/*`: registration, login, identity, and logout.
- `/api/courses/*`: course ownership, documents, graphs, diagnostics, mastery,
  planning, lectures and revision exports.
- `/api/plans/*` covers recovery, revisions, agendas and ICS downloads.
- `/api/ai/*`: public exercises, provider status and mathematical solving.

The generated contract is in [openapi.json](openapi.json). Usage examples and
authentication requirements are in [docs/api-guide.md](docs/api-guide.md).

## Technology stack

- Python and FastAPI
- Pydantic 2 and SQLAlchemy 2
- SQLite
- NetworkX
- pypdf and optional Windows OCR
- BM25-style local retrieval
- Optional ONNX MiniLM, sentence-transformers, and reranking
- Optional OR-Tools CP-SAT
- Optional LangGraph
- React 19 and TypeScript
- Vite and Tailwind CSS
- Vitest and React Testing Library
- n8n as optional local workflow integration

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

Do not run these commands if they would conflict with an active server or modify
an environment being used by another developer.

## Documentation

- [Architecture](docs/architecture.md)
- [Installation](docs/installation.md)
- [Algorithms](docs/algorithms.md)
- [Evaluation](docs/evaluation.md)
- [API guide](docs/api-guide.md)
