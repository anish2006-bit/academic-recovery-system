# API Guide

## Contract

The interactive contract is available at `/docs` when the FastAPI server is
running. The generated machine-readable contract is `openapi.json` in the
repository root.

Example baseline URL:

```text
http://127.0.0.1:8000
```

Advanced frontend development commonly uses port 8002. The frontend sends
relative `/api` paths through Vite and does not require a browser CORS origin.

## Authentication

Register or log in:

```http
POST /api/auth/register
Content-Type: application/json

{"username":"student1","password":"replace-with-a-local-password"}
```

Passwords in this implementation must be 15 to 256 characters. Usernames use
letters, digits, underscores, dots, or hyphens and must be 3 to 64 characters.
The response contains a bearer token and an expiration timestamp:

```json
{
  "username": "student1",
  "access_token": "<token>",
  "token_type": "bearer",
  "expires_at": 0
}
```

Send the token on protected routes:

```http
Authorization: Bearer <token>
```

Bearer tokens expire after eight hours. `/api/auth/logout` revokes the current
login. `/api/auth/me` returns the account identity.

Course routes are protected and apply account ownership checks. Student names
inside a course are labels managed by that account, not separate login accounts.

## Public endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness response |
| POST | `/api/plan` | Stateless baseline greedy plan |

`/api/health`, registration, login and `/api/plan` are public. PDF preview and
course operations are authenticated.

The `/api/plan` request uses topic weights, initial mastery, planned duration,
and prerequisite names:

```json
{
  "available_minutes": 90,
  "topics": [
    {
      "name": "Vectors",
      "weight": 8,
      "mastery": 0.3,
      "minutes": 60,
      "requires": []
    },
    {
      "name": "Momentum",
      "weight": 10,
      "mastery": 0.1,
      "minutes": 60,
      "requires": ["Vectors"]
    }
  ]
}
```

The response includes 15-minute sessions, unused minutes, and deferred topics.

Preview a PDF as raw `application/pdf` bytes. This route requires a bearer token
but does not persist the document:

```http
POST /api/pages?ocr=true
Content-Type: application/pdf
Authorization: Bearer <token>

<PDF bytes>
```

## Accounts and courses

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Create bearer login |
| GET | `/api/auth/me` | Get current identity |
| POST | `/api/auth/logout` | Revoke current login |
| POST | `/api/courses` | Create course |
| GET | `/api/courses` | List owned courses |
| GET/PATCH/DELETE | `/api/courses/{course}` | Read, update, or delete course |
| GET | `/api/students` | List student labels visible to account |

Course settings can include an exam timestamp and a daily minute budget.

## Documents and retrieval

| Method | Path | Purpose |
|---|---|---|
| POST/GET | `/api/courses/{course}/documents` | Upload or list documents |
| GET/PATCH/DELETE | `/api/courses/{course}/documents/{document}` | Read metadata or update/delete |
| GET | `/api/courses/{course}/documents/{document}/pages` | Read stored pages and chunks |
| GET | `/api/courses/{course}/search` | BM25 or semantic search |
| POST | `/api/courses/{course}/ai/search` | Advanced retrieval with filters |
| POST | `/api/courses/{course}/reanalyse` | Analyze quality, concepts, graph suggestions, PYQs and assignment links |
| POST | `/api/courses/{course}/auto-plan` | Build and persist targets from course analysis |
| POST | `/api/courses/{course}/compare-sources` | Compare selected source categories |

The basic search endpoint accepts `q`, `k`, and `hybrid` query parameters.
Hybrid retrieval needs a configured local dense encoder.

Advanced search accepts a JSON `semantic.Query` with mode `bm25`, `dense`, or
`hybrid`, result count, optional kind/year/source filters, and optional reranking.

Only process trusted PDFs. OCR is optional and formulas are not verified by the
backend as LaTeX.

## Prerequisite graphs

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/courses/{course}/graph` | Analyze saved graph |
| POST | `/api/courses/{course}/graph` | Replace graph nodes |
| GET/PATCH/DELETE | `/api/courses/{course}/graph/{topic}` | Read, rename/update, or remove topic |

The graph response includes nodes, edges, topological order, missing names,
prerequisite closure, target path, and optional edge explanations. Reanalysis
proposes edges from section order and explicit dependency cues; suggestions are
acyclicity-checked and must be reviewed before acceptance. `save_topics` saves
reviewed topics and accepted edges.

The reanalysis report also includes PYQ extraction coverage, mark/year
observations and heuristic assignment-to-exam connections. OCR gaps may result
in inferred marks or mismatch warnings. These outputs are not exam predictions.

## Mastery and diagnostics

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/courses/{course}/assessments` | Record a correct or incorrect response |
| GET | `/api/courses/{course}/mastery` | Retrieve mastery profile and history |
| POST/GET | `/api/courses/{course}/diagnostics` | Add or list multiple-choice questions |
| POST | `/api/courses/{course}/diagnostics/{question}/grade` | Grade a submitted choice |
| GET | `/api/courses/{course}/pyq` | Aggregate prior-year question patterns |

Assessment and diagnostics update one local mastery estimate per course,
student label, and topic. BKT parameters are fixed after the first attempt if
custom parameters are supplied.

Free-response grading is not implemented. Rubrics are currently feedback text
attached to stored multiple-choice diagnostics.

## Planning and recovery

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/courses/{course}/optimize` | Create a persisted plan |
| POST | `/api/courses/{course}/compare` | Compare allocation methods |
| POST | `/api/plans/{plan}/recover` | Report session progress and revise plan |
| GET | `/api/plans/{plan}/revisions` | Read plan revision history |
| GET | `/api/courses/{course}/plans` | List saved plans for a student |
| GET | `/api/plans/{plan}/agenda` | Read the latest plan agenda |
| GET | `/api/plans/{plan}/calendar.ics` | Download UTC calendar events |

An optimize request includes a student label and an advanced `Window`:

- available minutes;
- topic weight, mastery, duration, rate, prerequisites;
- availability and deadline;
- algorithm;
- break and revision reserves;
- optional disruption penalty.

The available algorithms are `equal`, `priority`, `marginal`, and `dp`.

Recovery reports the next pending session:

```json
{
  "session_id": 12,
  "status": "completed",
  "elapsed": 75
}
```

Valid statuses are `completed` and `missed`. `elapsed` must cover the reported
session and fit the original window.

## Direct solver

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/ai/solve` | Run stateless equal, priority, marginal, exact, or CP-SAT solver |

This endpoint uses 15-minute blocks and can return an exact or heuristic status.
CP-SAT is unavailable unless OR-Tools is installed. Exact search is limited to
seven topics and 180 minutes.

## Optional AI and lecture endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ai/status` | Report provider and model availability |
| POST | `/api/courses/{course}/ai/ask` | Ask against course context |
| POST | `/api/courses/{course}/ai/tutor` | Generate an opt-in lesson |
| POST | `/api/courses/{course}/ai/workflow` | Run a local content workflow |
| POST | `/api/ai/public-tutor` | Generate public, no-course-context tutoring |
| POST | `/api/courses/{course}/lectures/transcript` | Store a transcript |
| POST | `/api/courses/{course}/lectures/youtube` | Store authorized YouTube captions |
| POST | `/api/courses/{course}/lectures/recommend` | Recommend lecture passages |
| POST | `/api/courses/{course}/lectures/recording` | Upload local audio for transcription |
| POST | `/api/courses/{course}/revision` | Add or retrieve revision notes |

Availability is environment-dependent. Private course material stays outside the
public tutoring endpoint. Live remote providers and local model weights are
optional.

## Status and error codes

| Code | Meaning |
|---|---|
| 200 | Successful request |
| 204 | Successful request with no response body |
| 401 | Login required or expired/invalid bearer token |
| 404 | Unknown course, plan, document, topic, or question |
| 409 | Concurrent database conflict |
| 422 | Invalid or inconsistent input |
| 429 | Login/register rate limit reached |
| 503 | Optional local model or provider unavailable |
| 504 | OCR process timed out |

FastAPI validation errors use Pydantic response structures. Authentication
validation for `/api/auth/*` is normalized to a 422 detail. Concurrent database
updates can return a 409 conflict requesting reload and retry.

## OpenAPI refresh

After changing backend schemas, regenerate the canonical root `openapi.json`
from `backend.main.app` and verify it against the application schema. Keep
credentials, uploaded PDF bytes, transcripts, and local model paths out of
committed API examples.
