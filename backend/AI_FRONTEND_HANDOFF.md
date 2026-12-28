# Academic assistance API

The existing routes and component schemas are unchanged. Use openapi.generated.json for complete types. Each request below uses JSON. Course examples use /api/courses/1/ai as the prefix. The two global endpoints use /api/ai.

## Startup

Use a separate port while another server is running. From the repository root in PowerShell run

```powershell
.venv/advanced/Scripts/python -m pip install -r backend/requirements-advanced.txt
$env:MINILM_DIR = (Resolve-Path .venv/advanced/minilm).Path
.venv/advanced/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
```

On another machine create the isolated environment first with `.venv/Scripts/python -m venv .venv/advanced`. The MiniLM directory must contain tokenizer.json and model.onnx from the revision recorded in PROGRESS.md. Omit MINILM_DIR for keyword-only use. The base environment runs without LangGraph, MiniLM or CP-SAT. Proxy /api to the desired server. Keep this unauthenticated API on loopback.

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

