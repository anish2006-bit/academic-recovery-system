# Academic Recovery

Academic Recovery is a local-first study planning and academic support application. It combines a FastAPI backend, a React and TypeScript frontend, SQLite persistence, prerequisite graphs, document retrieval, mastery estimates, schedule optimization, and optional local or cloud-assisted features.

## Repository layout

- `backend/`: FastAPI application and Python services.
- `frontend/`: React 19, TypeScript, Vite, Tailwind CSS, and Vitest application.
- `experiments/`: reproducible synthetic benchmarks and result artifacts.
- `docs/`: architecture, installation, algorithm, evaluation, and API documentation.
- `openapi.json`: generated API contract for the current backend.
- `recovery.sqlite3`: local SQLite database used by the default configuration.

## Current status

| Area | Status |
|---|---|
| Stateless study planner | Completed |
| Windows PDF text extraction | Completed |
| Optional Windows OCR | Implemented; limited equation accuracy |
| Account registration and bearer login | Completed for the local application |
| Course, document, graph, plan, and mastery persistence | Completed |
| Equal, priority, marginal, and DP allocation | Completed; experimental |
| Exact and CP-SAT scheduling | Implemented with limits |
| Adaptive recovery from missed sessions | Implemented |
| BKT and Beta mastery estimates | Implemented; BKT not independently calibrated |
| BM25 and optional local dense/hybrid retrieval | Completed or optional |
| Multiple-choice diagnostics | Completed |
| Lecture transcripts and YouTube transcript ingestion | Implemented; live caption access requires authorization |
| Local n8n reminder workflows | Implemented; inactive templates |
| Public AI tutoring | Implemented as opt-in integration |
| Private local Ollama or local retrieval generation | Optional and environment-dependent |
| Equation-to-LaTeX recognition | Planned; not verified |
| Free-response grading and outcome calibration | Partially implemented / planned |
| Production identity, MFA, and administrative roles | Planned |

The project is an academic prototype. Synthetic benchmark results measure
allocation behavior, not real learning outcomes.

## Quick start on Windows

Python 3.12 is the documented baseline.

```powershell
Set-Location C:\path\to\recovery-dev
.\start.cmd
```

`start.cmd` creates `.venv`, installs `backend/requirements.txt`, runs the test
suite, and starts the API at `http://127.0.0.1:8000`. Interactive API
documentation is available at `http://127.0.0.1:8000/docs`.

The frontend is developed independently. The current frontend Vite configuration
expects the advanced backend on `127.0.0.1:8002`. Before starting it:

```powershell
.\.venv\advanced\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
cd frontend
npm.cmd install
npm.cmd run dev
```

The frontend is normally available at `http://127.0.0.1:5173`. Full setup and
optional environments are described in [docs/installation.md](docs/installation.md).

## API overview

- `POST /api/plan`: stateless greedy 15-minute study plan.
- `POST /api/pages`: stateless PDF text extraction.
- `/api/auth/*`: registration, login, identity, and logout.
- `/api/courses/*`: course ownership, documents, graphs, diagnostics, mastery,
  planning, recovery, lectures, and exports.
- `/api/ai/*`: solver and optional model-assisted features.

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
