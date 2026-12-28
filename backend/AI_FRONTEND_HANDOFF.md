# Academic assistance API

**Authentication required.** See [account integration and upgrade instructions](AUTH_HANDOFF.md) before switching the frontend proxy.

The existing routes and component schemas are unchanged. Use openapi.generated.json for complete types. Each request below uses JSON. Course examples use /api/courses/1/ai as the prefix. The two global endpoints use /api/ai.

## Startup

Use a separate port while another server is running. From the repository root in PowerShell run

```powershell
.venv/advanced/Scripts/python -m pip install -r backend/requirements-advanced.txt
$env:MINILM_DIR = (Resolve-Path .venv/advanced/minilm).Path
.venv/advanced/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
```

On another machine create the isolated environment first with `.venv/Scripts/python -m venv .venv/advanced`. The MiniLM directory must contain tokenizer.json and model.onnx from the revision recorded in PROGRESS.md. Choose bm25 for keyword-only use. The base environment runs without LangGraph, MiniLM or CP-SAT. Proxy /api to the desired server. Keep this development API on loopback.

## Routes

| Method and path | Request | Response |
|---|---|---|
| GET /api/ai/status | none | Availability with provider name and configuration flags for private_generation, dense and reranker. Add ?probe=true to check local_available against the local Ollama model list. No cloud probe is made. |
| POST /api/ai/solve | Problem with topics, available_minutes, method and optional constraints | Result with status, study blocks, revision_starts, utility, disruption, objective, gap and seconds_limit. Stateless. |
| POST /search | Query with text, mode (bm25, dense, hybrid), k, optional exact source, kind, year and rerank | Hit[] with document_id, source, page, start, text and score |
| POST /ask | Ask extends Query with context_chars and history of role/text pairs | Answer with status, sources, items and optional tokens |
| POST /tutor | Lesson extends Ask with student, topic, task, concepts, step and wait | Teaching with topic, mastery, difficulty, response and next_step |
| POST /workflow | Action with lesson, optional intent, max_steps and matching payload | Outcome with engine, status, intent, log, path, review, optional estimate, change and teaching |

## Examples

POST /api/ai/solve

```json
{"method":"exact","available_minutes":50,"continuous":30,"pause":5,"revision":15,"topics":[{"name":"Force","minutes":30,"deadline":30,"weight":1,"mastery":0}]}
```

Response excerpt

```json
{"status":"exact","study":[{"topic":"Force","start":0,"minutes":15},{"topic":"Force","start":15,"minutes":15}],"revision_starts":[35],"gap":0}
```

All times are relative minutes. Use equal, priority, marginal, exact or cp. Exact accepts at most seven topics and 180 minutes. CP uses seconds as a time limit. Display OPTIMAL or FEASIBLE as returned. Treat UNKNOWN, unavailable and infeasible as no solution. Optional previous maps names to previously scheduled minutes. Penalty applies per absolute changed block. This route does not produce a saved plan ID.

POST /api/courses/1/ai/ask

```json
{"text":"What is force?","mode":"hybrid","k":3,"history":[{"role":"user","text":"Explain mechanics."}]}
```

An empty course returns

```json
{"status":"insufficient","sources":[],"items":[],"tokens":null}
```

POST /api/courses/1/ai/workflow

```json
{"lesson":{"student":"s","topic":"Force","text":"Quiz me","task":"diagnostic","wait":true,"concepts":["Force","Work"]},"intent":"quiz"}
```

Use the nested lesson alone for /tutor. Task values are beginner, detailed, derivation, numerical, formulas, summary, flashcards, practice, diagnostic, mistake, doubt and concepts. Include the attempted solution in text for mistake analysis. On Next, send next_step as step with the same concept list. Send history explicitly. On quiz screens hide item.answer until reveal. Submit graded results separately.

Workflow infers only review, quiz or tutor. Explicit assess requires assessment, plan requires plan, and recover requires plan_id and report. Use the existing Assessment, Create and Report schemas described in FRONTEND_HANDOFF.md. Match student and course. These actions persist via the original services. A limit exit rolls back writes. Review prioritizes low mastery and includes unassessed topics. Tool logs contain names only.

## Rendering and privacy

Each item contains content, optional answer and one-based sources indexing the response's sources array. Link to the returned document_id and one-based page. Render untrusted text safely, disable raw HTML and use a restricted LaTeX renderer. Generated content is unverified. Show extractive passages as quotations. Offline cloze exercises use exact source words. Test fixtures must display a test label. Never infer citations from generated prose.

Set environment variables outside the client. The placeholder file is not loaded automatically. Default generation is disabled. AI_PROVIDER=test enables deterministic fixtures. AI_PROVIDER=ollama requires OLLAMA_MODEL and a local-only Ollama server at 127.0.0.1:11434 with cloud disabled. Gemini requires AI_PROVIDER=gemini, ALLOW_CLOUD=1, GEMINI_MODEL and GEMINI_API_KEY. The Python adapter accepts explicitly public prompts only. Course routes always mark prompts private and cannot use Gemini. Never send credentials to the browser. LOCAL_EMBEDDINGS and LOCAL_RERANKER optionally point to preinstalled Sentence Transformers directories with requirements-ml.txt installed.

HTTP 404 indicates missing records, 409 a concurrent change, 422 invalid input, 503 a missing local retrieval model. Retry searches with bm25 and rerank=false. Generation failures return unavailable, invalid_response or rate_limited with retained excerpts. Do not retry writes automatically. The workflow can return unavailable for missing models.


## Course dashboard and library integration

The following paths use /api/courses/{course} as their prefix unless they start with /api. Existing clients may omit all new optional fields. Use the generated OpenAPI types. Database initialization creates additional tables for settings, rationales and diagnostic records without changing existing columns. Back up local data before deploying an updated build.

### Dashboard

- POST /api/courses accepts `{"name":"Mechanics","exam_at":"2027-05-20T09:30:00+05:30","daily_minutes":90}`. GET /api/courses and the creation response include id, name, exam_at and daily_minutes. Use a timezone-aware ISO timestamp. Compute the countdown in the client.
- PATCH /api/courses/{course} accepts any subset of those fields. Omitted settings stay unchanged. Send null to clear either setting.
- DELETE /api/courses/{course} returns 204. Confirm in the UI before calling. It permanently removes associated documents, topics, diagnostics, attempts, mastery, plans and revisions in one transaction.
- GET /plans?student=s returns newest first. Each item contains plan_id, student, algorithm, status (active, incomplete or completed) and latest (the full Change snapshot). Use latest.after for pending IDs. GET /api/plans/{plan_id}/revisions remains available.
- GET /api/students returns sorted distinct student identifiers from saved attempts, mastery and plans. These labels are private to the signed-in account.

### Documents and exam papers

- POST /documents returns duplicate=true when identical bytes already exist in that course. Original metadata wins. The list endpoint defaults duplicate to false.
- PATCH /documents/{document_id} accepts `{"kind":"exam","year":2025}` or either field alone. Pass null to clear year. DELETE /documents/{document_id} returns 204. Both operations are course-scoped.
- GET /documents/{document_id}/pages returns an array of `{"page":1,"text":"Example","chunks":[{"start":0,"text":"Example"}]}`. Page numbers start at one. Chunk offsets count words from zero. Blank pages remain in the response.
- GET /search?q=force&hybrid=true now shares the encoder with /ai/search. The advanced interpreter automatically detects .venv/advanced/minilm when neither model variable is set. Explicit MINILM_DIR takes priority. Run the updated backend with the advanced interpreter for ONNX support. An already-running process keeps its old code. If unavailable, retry without hybrid.
- GET /pyq?years=2023&years=2025&pattern=standard filters before grouping and weighting. Omit years to include undated exams. Other patterns are parenthesized for (1) and numbered for 1 followed by whitespace. coverage reports document_id, questions and unparsed_lines per paper. Unparsed counts nonblank lines before the first match on each page, including headers. Subsequent lines are treated as continuations.

### Graph and diagnostics

- PATCH /graph/{topic} accepts `{"name":"Momentum","requires":["Force"],"reasons":{"Force":"Impulse changes momentum"}}`. Encode the original topic name in the URL. Supplying requires replaces that list. Supplying reasons replaces the notes for that child. GET /graph exposes reasons keyed by child then prerequisite. Renames retain topic IDs and update dependent edges and live plan settings. Historical revision snapshots keep the names used at the time.
- DELETE /graph/{topic} returns 204 or 409 for dependent topics, saved plans or assessment records. Remove incoming references from dependents first. Cycles and invalid graphs return 422.
- POST /diagnostics accepts `{"topic":"Force","text":"SI unit of force?","choices":["Joule","Newton"],"correct_index":1,"rubric":"Force is measured in newtons."}`. Returns id, topic, text and choices. GET /diagnostics?topic=Force lists questions without answer keys. Omit topic to list all.
- POST /diagnostics/{question_id}/grade accepts `{"student":"s","choice":1}`. Indices start at zero. Returns correct, rubric and mastery. Each submission records one attempt and updates both mastery models. Do not additionally submit /assessments. GET /mastery includes bkt_calibrated=false.

### Read-only comparison

POST /compare?lost_minutes=30 accepts the same JSON as /optimize. Omit algorithm. All four methods run using the same stored mastery and saved prerequisite checks. Example body

```json
{"student":"s","available_minutes":90,"topics":[{"name":"Force","weight":2,"mastery":0,"minutes":45}]}
```

The response is keyed by equal, priority, marginal and dp. Each value contains allocation, runtime_ms, constraint_violations, utilization_pct and recovery. Server timing covers the allocator only. Utilization is study minutes divided by available minutes, excluding breaks and revision from the numerator. Recovery is null unless lost_minutes is supplied. It repeats the measurement after losing the start of the window with the initial allocation as the disruption reference. No plan or revision is written. Save only the selected method through /optimize.

See BACKEND_LIMITATIONS.md for outstanding requests.

## Authentication, scanned pages and evidence validation

Follow [AUTH_HANDOFF.md](AUTH_HANDOFF.md) before switching servers. Register or sign in, then attach the bearer token to every course, plan, AI and student request. A 401 requires a new sign-in. Existing profile names remain labels inside the signed-in account.

Add ocr=true to the existing POST /api/pages or POST /api/courses/{course}/documents query string to request local OCR on pages with no text layer. The default is false. Show a local processing message and allow for 503 or 504. Existing document hashes are reused. See [OCR_NOTES.md](OCR_NOTES.md) for page handling and mathematical notation limitations.

Generated items now include quotes in the same order as item.sources. Each quote must match the referenced excerpt after whitespace normalization. Rejecting a malformed response produces invalid_response with no generated items. Display retained sources as plain text and keep quiz and flashcard answers hidden until reveal. A verified excerpt establishes provenance only. It cannot establish factual or mathematical correctness.

For configuration see [PROVIDER_SETUP.md](PROVIDER_SETUP.md). Live provider inference remains untested. The local model download was deferred.
