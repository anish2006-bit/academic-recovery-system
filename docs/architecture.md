# Architecture

## System context

Academic Recovery is a local-first application intended to run on a user's
Windows machine. The frontend communicates with the FastAPI backend through
same-origin `/api` requests. The backend persists accounts, course data and
extracted document text in SQLite. Optional model runtimes run locally; only
the separate public tutoring flow can call an explicitly enabled remote
provider.

```mermaid
flowchart LR
    U[Student] --> F[React frontend\nVite on port 5173]
    F -->|same-origin /api proxy| B[FastAPI backend]
    B --> AUTH[Authentication and ownership checks]
    B --> DOC[PDF processing]
    B --> RET[BM25 and optional local MiniLM]
    B --> GRAPH[Graph and course analysis]
    B --> OPT[Planning and recovery]
    AUTH --> DB[(SQLite)]
    DOC --> DB
    GRAPH --> DB
    OPT --> DB
    RET --> TUTOR[Evidence-grounded tutoring]
    TUTOR -. optional .-> OLLAMA[Ollama on loopback]
    B -. public opt-in only .-> GEMINI[Gemini]
    B -. optional local media .-> WHISPER[Faster-Whisper]
    B -. inactive templates .-> N8N[Local n8n]
```

The baseline launcher starts the backend on port 8000. The frontend development
configuration and frontend integration code currently target an advanced backend
on port 8002. The two ports should be reconciled when a single deployment
process is added. They do not both need to run.

### Request and data flow

```mermaid
flowchart TD
    CLIENT[Browser client] --> API[FastAPI route]
    API --> CHECK{Protected route?}
    CHECK -->|Yes| ID[Bearer token and course ownership]
    CHECK -->|No| PUBLIC[Health or stateless planner]
    ID --> SERVICE[Course service]
    PUBLIC --> SERVICE
    SERVICE -->|Upload| TMP[Bounded temporary PDF file]
    TMP --> NATIVE[pypdf native text]
    NATIVE --> OCR[Optional Windows OCR]
    OCR --> QUALITY[Page quality and chunking]
    QUALITY --> STORE[(SQLite extracted text)]
    SERVICE -->|Question| PASS[Quality-filtered passages]
    PASS --> SEARCH[BM25 or optional local dense/hybrid retrieval]
    SEARCH --> GROUND[Evidence and quote checks]
    GROUND --> ANSWER[Extractive answer or local Ollama generation]
    SERVICE --> GRAPH[Prerequisite and course analysis]
    SERVICE --> SCHEDULE[Plan, recovery and calendar services]
    GRAPH --> STORE
    SCHEDULE --> STORE
```

`/api/health` and the stateless `/api/plan` endpoint are public. Registration
and login are public authentication operations; other account, course, AI,
lecture and document-preview routes require a bearer token. Course resources
also enforce account ownership. The authenticated `/api/pages`
preview extracts text without saving a course document. Course document
uploads persist extracted pages and chunks, not the original PDF bytes.

## Backend structure

The FastAPI application is assembled in `backend/main.py`. Public stateless
endpoints include `/api/health` and `/api/plan`; registration and login are
public authentication operations. `/api/pages` and the course routers are
protected by bearer authentication.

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
    MAIN --> ANALYSIS[course_analysis.py]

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
    ANALYSIS --> DISC[discovery.py / cross.py / pyq.py]
    ANALYSIS --> GRAPH
    ANALYSIS --> PLAN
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
    Course ||--o| Ownership : owned_by
    Course ||--o| CourseSettings : configures
    Course ||--o{ Document : contains
    Document ||--o{ PageRepair : overlays
    Course ||--o{ Topic : contains
    Course ||--o{ StudyPlan : has
    Topic ||--o{ Mastery : has
    Topic ||--o{ Attempt : records
    Topic ||--o{ Diagnostic : defines
    Topic ||--o{ Reason : explains
    Diagnostic ||--o{ Response : receives
    StudyPlan ||--o{ StudySession : contains
    StudyPlan ||--o{ Revision : records
    Topic ||--o{ Reason : child
    Topic ||--o{ Reason : prerequisite
    Account ||--o{ RememberedSession : remembers
```

Key relationships:

- Ownership is the authorization boundary between an account and a course.
- `CourseSettings` holds one exam timestamp and daily-minute value per course.
- Topics belong to one course and store prerequisite names as JSON lists.
- `Reason` stores optional explanations for prerequisite edges. The edge itself
  is represented by topic names, not a normalized edge table.
- Mastery and attempts are keyed by both student label and topic.
- Student labels are not separate accounts: one authenticated account may manage
  multiple student labels.
- Study plans contain settings JSON and versioned session/revision state.
- Diagnostic responses and attempts retain student submissions and snapshots.
- `PageRepair` stores optional replacement text as a separate overlay; it does
  not overwrite the original extracted page.

## Processing flows

### PDF ingestion

The upload endpoint streams raw PDF bytes to a temporary file with limits on
request size, page count, extracted text and concurrent processing. The backend
detects duplicate content by digest, extracts native pages with pypdf, optionally
attempts local Windows OCR for pages without readable text, assesses page
quality, chunks the extracted text and stores pages/chunk metadata on the course
document record. The original PDF file is removed with the temporary directory.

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

### Retrieval and tutoring

BM25 retrieval is available without model files. Dense retrieval requires a
local ONNX MiniLM bundle or `LOCAL_EMBEDDINGS`; hybrid retrieval combines
lexical and dense rankings with reciprocal-rank fusion. Reranking is optional
and requires `LOCAL_RERANKER`. Retrieval applies course-code isolation when
course codes are present in document headers or names.

Tutoring selects quality-filtered passages, rejects prompt-injection-like
content, and checks generated citations against exact evidence quotes. It
returns an extractive response or abstains when evidence is insufficient.
Optional Ollama generation uses the local loopback service. Gemini is rejected
for private course prompts; its public tutoring endpoint is a separate,
consent-gated feature.

### Graph, PYQ and assignment analysis

`course_analysis.py` combines page-quality checks, concept discovery,
prerequisite suggestions, PYQ history, assignment-to-exam links and scheduling
targets. Section-order and dependency-cue edges are suggestions; they are
validated as acyclic and require review before acceptance. PYQ and assignment
links use extracted question text, mark/year metadata and lexical or optional
dense similarity, so incomplete OCR can reduce coverage or create noisy
matches. These results are evidence for review, not predictions.

## Privacy and deployment boundaries

- SQLite is the default local persistence store.
- Authentication passwords are hashed with PBKDF2-SHA256; bearer tokens are
  stored only as SHA-256 fingerprints.
- `/api/health`, `/api/plan`, and account registration/login are public.
- `/api/pages` and protected course routes require an account bearer token.
- Private course material is not sent to public providers by the default local
  retrieval and private-generation path.
- Environment variables are used for optional provider and model configuration.
- Live n8n, remote providers, and external downloads are not required for
  baseline operation.

## Implementation status

Completed: local authentication, account-course ownership, SQLite persistence,
PDF extraction, topic and mastery records, baseline and advanced planners,
retrieval, diagnostics, calendar export, and the React API client.

Implemented but optional or environment-dependent: Windows OCR, dense and hybrid
retrieval, reranking, Ollama and public Gemini generation, lecture ingestion,
Faster-Whisper recording ingestion, LangGraph workflows, and n8n templates.

Partially implemented or limited: formula recognition, free-response assessment,
handwritten OCR, mark/question extraction on degraded scans, provider reliability,
and account administration.
