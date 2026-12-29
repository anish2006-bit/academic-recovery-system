# Additive backend contract

**Authentication required.** See [account integration and upgrade instructions](AUTH_HANDOFF.md) before switching the frontend proxy.

Use backend/openapi.generated.json. The root contract and original health, plan and pages routes remain unchanged. From the repo root in PowerShell run

```powershell
.venv/Scripts/python -m pip install -r backend/requirements.txt
.venv/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8001
```

Proxy /api to that port for same-origin requests. Keep this development service local. DATABASE_URL defaults to sqlite:///recovery.sqlite3. Extracted text and assessment history persist locally. Use trusted PDFs only.

## Examples

POST /api/courses with `{"name":"Math"}` returns `{"id":1,"name":"Math"}`. GET /api/courses lists records. Below, paths starting with + extend /api/courses/1. Response excerpts omit fields.

| Request | Result |
|---|---|
| POST +/documents?source=final.pdf&kind=exam&year=2024 with raw application/pdf bytes | `{"id":1,"pages":2,"empty_pages":[2],"chunks":1}` |
| GET +/documents | Metadata list. Duplicate bytes reuse the first record. |
| GET +/search?q=force&k=3 | `[{"document_id":1,"page":1,"text":"Define force","score":0.29}]` |
| POST +/graph with `[{"name":"Force"},{"name":"Work","requires":["Force"]}]` | Upserts by name, replacing submitted prerequisite lists. Missing references and cycles return 422. |
| GET +/graph?student=u&target=Work | `{"path":["Force","Work"],"edges":[["Force","Work"]]}` |
| GET +/pyq | `{"frequency":{"Force":1},"missing_marks":1}` from exam documents. Historical counts only. |
| POST +/assessments with `{"student":"u","topic":"Force","correct":false}` | `{"correct":0,"incorrect":1,"weak":true}` |
| GET +/mastery?student=u | Topic estimates and chronological history. Unassessed topics are absent. |
| POST +/optimize with `{"student":"u","algorithm":"dp","available_minutes":30,"topics":[{"name":"Force","weight":2,"mastery":0,"minutes":15}]}` | `{"plan_id":1,"after":[{"id":1,"topic":"Force","start":0,"minutes":15,"status":"pending"}]}` |
| POST /api/plans/1/recover with `{"session_id":1,"status":"missed"}` | `{"remaining":15,"after":[{"id":2,"start":15,"topic":"Force"}]}` |
| GET /api/plans/1/revisions | Initial and revised snapshots in order. |

Submit the full dependency closure including requires. Stored BKT overrides supplied mastery by topic name. Parameters are set on first assessment. Both models are uncalibrated. Report only the first pending session as completed or missed, optionally supplying elapsed minutes since window start. Replace pending IDs with after on each revision. Refresh history on conflict. Errors use detail.

Search defaults to offline BM25. For hybrid=true separately install requirements-ml.txt and point LOCAL_EMBEDDINGS to an existing licensed sentence-transformer directory. No model is bundled. Scores are rank fusion values in hybrid mode. PDF limits are 100 MB and 500 pages. See OCR_NOTES.md for automatic OCR and progress. Blank-only ingestion returns 422. Chunk size and overlap are in words.

See ALGORITHMS.md for constraints. Exam parsing uses numbered lines per page, explicit integer marks and supplied year. The Python pattern accepts number and body capture groups. Matching selects the highest positive topic-name cosine. Groups inherit the first similar earlier question. Weighted counts exclude unknown years and decay from the latest extracted year.
