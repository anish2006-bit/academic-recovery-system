# Academic Recovery

Academic Recovery is a local-first study planning and academic support project.
It addresses a practical problem: students need to turn course material, prior
exam questions, and missed study sessions into a manageable plan, while keeping
their documents and learning records on their own machine by default. It is an
engineering prototype, not a validated educational intervention.

## System overview

```mermaid
flowchart LR
    U[Student] --> UI[React and TypeScript UI]
    UI -->|same-origin /api| API[FastAPI]
    API --> AUTH[Authentication and course ownership]
    API --> DOC[PDF extraction and local OCR]
    API --> RET[BM25 and optional local embeddings]
    API --> ANA[Graph, PYQ and assignment analysis]
    API --> PLAN[Scheduling and recovery]
    AUTH --> DB[(SQLite)]
    DOC --> DB
    RET --> TUTOR[Evidence-grounded tutoring]
    TUTOR -. optional local generation .-> OL[Ollama on loopback]
    ANA --> DB
    PLAN --> DB
```

The backend is in `backend/`, the independent frontend in `frontend/`, synthetic
experiments and saved results in `experiments/`, and user-facing references in
`docs/`. The canonical generated API schema is [openapi.json](openapi.json).
See [architecture](docs/architecture.md) for data flow and database relations.

## Capabilities and status

| Area | Implementation status |
|---|---|
| Accounts, course ownership, documents, mastery and plans | Implemented for the local application |
| PDF text extraction and bounded uploads | Implemented; OCR is optional and Windows-only |
| Topic discovery and prerequisite suggestions | Implemented as reviewable suggestions; not treated as ground truth |
| Prior-year question analysis and assignment links | Implemented with heuristic extraction and explicit coverage warnings |
| Planning, recovery, comparison and calendar export | Implemented; methods optimize a configurable model, not measured outcomes |
| BM25 search and evidence-grounded answers | Implemented locally; abstains when evidence is insufficient |
| Dense/hybrid retrieval, reranking and Ollama generation | Optional; require local model/runtime setup |
| Public Gemini tutoring | Optional, explicitly consented, public-input path only |
| Formula recognition and validated free-response grading | Not implemented |
| Learning-outcome calibration, MFA and production administration | Future work |

## Technology choices

| Technology | Role and reason |
|---|---|
| FastAPI, Pydantic 2 | Typed HTTP contracts and request validation |
| SQLAlchemy 2, SQLite | Local relational persistence without a required database service |
| NetworkX | DAG checks, topological order and prerequisite closure |
| pypdf and Windows OCR | Native PDF text first; local OCR fallback for eligible pages |
| BM25, optional ONNX MiniLM | Lexical retrieval works without model downloads; local dense search is opt-in |
| React, TypeScript, Vite | Separate browser application with typed API integration |
| OR-Tools CP-SAT, n8n | Optional constrained optimization and inactive local workflow templates |

## Evaluation snapshot

Saved experiments are synthetic or small controlled evaluations. The scheduler
study covers 320 scenarios per method; marginal allocation averaged 9.661
synthetic utility versus 8.439 for equal allocation, with zero audited
constraint violations across the saved schedule and recovery evaluations. This
is not a measure of student
performance. In a 12-query retrieval sample, Recall@3 was 0.750 for BM25,
1.000 for dense MiniLM and 0.833 for hybrid. The synthetic printed OCR check
matched three of six strings exactly; each equation/symbol sample contained an
error. Methodology and caveats are in [evaluation](docs/evaluation.md).

## Windows development

The baseline launcher uses Python 3.12 when available and starts the API on
`127.0.0.1:8000`. The frontend development proxy targets the advanced API on
`127.0.0.1:8002`; the two modes are documented separately. For dependencies,
local Ollama setup and repeatable checks, follow [installation](docs/installation.md).

The advanced launcher expects its environment and frontend dependencies to
already exist:

```powershell
.\start-advanced.cmd --check
.\start-advanced.cmd
```

Open `http://127.0.0.1:5173` after startup. The launcher reuses compatible
services and does not refresh the configuration of an already-running process.

## Privacy and limitations

Course and account routes require bearer authentication; `POST /api/pages` also
requires authentication. The stateless `/api/plan` endpoint and health check
are public. Passwords are PBKDF2-SHA256 hashed and bearer tokens are stored as
SHA-256 fingerprints. PDF bytes are processed through temporary local files;
course uploads persist extracted text and chunks in SQLite. Public Gemini
tutoring is a separate consent-gated path; private course material is not sent
to Gemini. Optional Ollama generation is intended for a local loopback model.

OCR is not reliable for handwritten mathematics, equations are not verified as
LaTeX, and mark extraction or topic matching can be incomplete on degraded
scans. Retrieval and assignment connections are ranking heuristics. Mastery
parameters have not been calibrated against learner outcomes.

## Documentation

- [Installation and local configuration](docs/installation.md)
- [Architecture and data flow](docs/architecture.md)
- [Algorithms](docs/algorithms.md)
- [Evaluation methodology and results](docs/evaluation.md)
- [API guide](docs/api-guide.md)
