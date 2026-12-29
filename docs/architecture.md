# Architecture

## System context

Academic Recovery is a local-first application intended to run on a user's
Windows machine. The frontend communicates with the FastAPI backend through
same-origin `/api` requests. The backend persists application data in SQLite,
reads uploaded documents in memory, and may use optional local model runtimes.

```mermaid
flowchart LR
    U[Student or instructor] --> F[React frontend\nVite on port 5173]
    F -->|/api proxy| B[FastAPI backend]
    B -->|SQL| DB[(SQLite recovery.sqlite3)]
    B --> PDF[pypdf or Windows OCR]
    B --> RET[BM25 / local MiniLM]
    B --> OPT[Greedy / DP / exact / CP-SAT]
    B -. optional .-> OLLAMA[Local Ollama]
    B -. optional .-> GEMINI[Opt-in Gemini provider]
    B -. optional .-> WHISPER[Local Faster-Whisper]
    B -. optional .-> N8N[Local n8n]
```

The baseline launcher starts the backend on port 8000. The frontend development
configuration and frontend integration code currently target an advanced backend
on port 8002. The two ports should be reconciled when a single deployment
process is added. They do not both need to run.

## Backend structure

The FastAPI application is assembled in `backend/main.py`. Public stateless
endpoints include `/api/health`, `/api/plan`, `/api/pages`, and authentication.
Course routes and several advanced routers are protected by bearer
authentication.

```mermaid
flowchart TB
    MAIN[main.py] --> AUTH[auth.py]
    MAIN --> ROUTES[routes.py]
    MAIN --> DIAG[diagnostics.py]
    MAIN --> AI[ai_routes.py]
    MAIN --> LECT[lectures.py]
    MAIN --> REC[recordings.py]
    MAIN --> REV[revision.py]
    MAIN --> ICS[calendar_export.py]

    ROUTES --> DB[db.py]
    ROUTES --> DOC[documents.py / pdf.py]
    ROUTES --> GRAPH[graph.py]
    ROUTES --> MAST[mastery.py]
    ROUTES --> PLAN[recovery.py / optimization.py]
    ROUTES --> RET[retrieval.py / semantic.py]
    ROUTES --> PYQ[pyq.py]

    REV --> PLAN
    AI --> RAG[rag.py / tutor.py / workflow.py]
    AI --> PROVIDER[providers.py]
```

The backend uses dependency injection for SQLAlchemy sessions and account
authorization. SQLAlchemy commits sessions at the end of the request dependency
scope. SQLite foreign-key enforcement is enabled for the default engine.

## Frontend structure

The frontend is an independently developed Vite application. `src/lib/api.ts`
contains the API client, `src/types/api.ts` mirrors API contracts, and React
components provide authentication, course, document, graph, mastery, planner,
comparison, lecture, and AI views.

API calls are made with relative `/api` URLs and rely on the Vite proxy for
local backend routing. This avoids exposing a direct backend URL in the browser
for normal development. Uploaded PDF bytes are sent to the backend and are not
stored in browser storage.

## Database model

The schema is defined in `backend/db.py` and created with `create_all` when the
database is opened.

```mermaid
erDiagram
    Account ||--o{ Login : has
    Account ||--o{ Ownership : owns
    Course ||--o{ Ownership : has
    Course ||--o| CourseSettings : configures
    Course ||--o{ Document : contains
    Course ||--o{ Topic : contains
    Course ||--o{ StudyPlan : has
    Topic ||--o{ Mastery : has
    Topic ||--o{ Attempt : records
    Topic ||--o{ Diagnostic : defines
    Topic ||--o{ Reason : explains
    Diagnostic ||--o{ Response : receives
    StudyPlan ||--o{ StudySession : contains
    StudyPlan ||--o{ Revision : records
```

Key relationships:

- Ownership is the authorization boundary between an account and a course.
- `CourseSettings` holds one exam timestamp and daily-minute value per course.
- Topics belong to one course and store prerequisite names as JSON lists.
- Mastery and attempts are keyed by both student label and topic.
- Student labels are not separate accounts: one authenticated account may manage
  multiple student labels.
- Study plans contain settings JSON and versioned session/revision state.
- Diagnostic responses and attempts retain student submissions and snapshots.

## Processing flows

### PDF ingestion

The document endpoint accepts raw PDF bytes. The backend detects duplicate
content by digest, extracts native pages with pypdf, optionally attempts local
Windows OCR for pages without text, chunks the extracted text, and stores the
pages and chunk metadata on the course document record.

PDF and OCR processing is local. The OCR script must be permitted to run on
Windows, and only trusted PDFs should be supplied.

### Course planning

A course optimization request is validated against the saved topic graph,
refreshed with stored mastery for the selected student label, allocated over
15-minute blocks, persisted as a plan, and returned as a change record.
Reporting the next pending session creates revised allocations and stores both
the session status and the revision snapshot.

### Recovery

When a session is completed or missed, the backend marks it in the plan,
supersedes pending sessions, calculates elapsed study time, and computes a fresh
allocation. Recovery is constrained to the remaining window and can apply a
disruption penalty to reduce differences from the previous allocation.

### Retrieval

BM25 retrieval is available without an embedding model. Dense retrieval requires
a local ONNX MiniLM bundle or `LOCAL_EMBEDDINGS`. Hybrid retrieval combines
BM25 and dense rankings. Reranking is optional and requires `LOCAL_RERANKER`.

## Privacy and deployment boundaries

- SQLite is the default local persistence store.
- Authentication passwords are hashed with PBKDF2-SHA256; bearer tokens are
  stored only as SHA-256 fingerprints.
- The public `/api/plan` and `/api/pages` endpoints do not require authentication.
- Protected course routes require an account bearer token.
- Private course material is not sent to public providers by the default local
  retrieval and private-generation path.
- Environment variables are used for optional provider and model configuration.
- Live n8n, remote providers, and external downloads are not required for
  baseline operation.

## Implementation status

Completed: local authentication, account-course ownership, SQLite persistence,
PDF extraction, topic and master records, baseline and advanced planners,
retrieval, diagnostics, calendar export, and the React API client.

Implemented but optional or environment-dependent: Windows OCR, dense and hybrid
retrieval, reranking, AI providers, lecture ingestion, Faster-Whisper,
Faster-Whisper recording ingestion, LangGraph workflows, and n8n templates.

Partially implemented or limited: formula recognition, free-response assessment,
provider reliability, and account administration.
