# Requested Backend Contracts

The frontend currently integrates directly with `backend/openapi.generated.json` on port `8001`. The following requested capabilities do not have dedicated backend endpoints yet and should not be fabricated on the client.

## 1. Course & Dashboard Persistence
- **Exam date and countdown:** No field or endpoint stores a course exam date/time or target daily study budget. Add optional `exam_at` (ISO-8601 timestamp) on `POST /api/courses` and `PATCH /api/courses/{course}`, returned in `CourseView`.
- **Course edit/delete:** Add `PATCH /api/courses/{course}` and `DELETE /api/courses/{course}` so students can rename or remove courses.
- **List saved plans for a course:** `POST /api/courses/{course}/optimize` returns `plan_id`, and `GET /api/plans/{plan_id}/revisions` fetches revisions for a known ID, but there is no `GET /api/courses/{course}/plans?student=...` endpoint. Returning saved plan IDs (with latest summary and status) would let users reload active plans across sessions without relying on browser storage.

## 2. Document Library & Retrieval
- **Duplicate upload indicator:** `POST /api/courses/{course}/documents` reuses the existing record for duplicate PDF bytes without an explicit `duplicate: boolean` flag (the frontend currently infers duplicates by comparing the returned `id` against previously loaded documents).
- **Document management:** Add `DELETE /api/courses/{course}/documents/{document_id}` and `PATCH /api/courses/{course}/documents/{document_id}` to reclassify `kind` or correct `year`.
- **Per-document page text:** `GET /api/courses/{course}/documents` returns metadata only (`pages`, `empty_pages`, `chunks`). Add `GET /api/courses/{course}/documents/{document_id}/pages` to browse extracted text for an already-ingested document alongside its chunks.
- **OCR support & local embeddings:** Scanned/image-only pages return empty text, and `hybrid=true` returns HTTP `503` unless `requirements-ml.txt` and `LOCAL_EMBEDDINGS` are configured.

## 3. Knowledge Graph
- **Topic delete/rename:** `POST /api/courses/{course}/graph` upserts by topic `name` and replaces `requires`, but does not remove or rename deleted topics. Add `DELETE /api/courses/{course}/graph/{topic}` (or explicit `replace` flag) and rename support.
- **Prerequisite rationale:** Optional edge note/reason field explaining why topic B depends on topic A.

## 4. Previous-Year Question Analytics
- **Year filtering on the API:** `GET /api/courses/{course}/pyq` computes `frequency`, `known_marks`, and `weighted_counts` across all exam documents. Adding optional `years` query parameters would avoid client-side recomputation when filtering.
- **Extraction diagnostics:** Expose counts of skipped/unparsed lines per paper so coverage can be reported beyond `missing_marks`, `missing_year`, and `unmatched`.
- **Custom exam question pattern:** The backend documents a configurable pattern internally, but it is not exposed via query parameter on `/api/courses/{course}/pyq`.

## 5. Student Mastery & Diagnostic Assessments
- **Question bank & grading:** `POST /api/courses/{course}/assessments` accepts `{ student, topic, correct, diagnostic, parameters }`, so students currently self-report correctness. Add endpoints for stored diagnostic items (question text, choices/rubric, topic mapping) if automated grading is needed.
- **Confidence / calibration metadata:** `beta_sd` is returned and displayed as Beta posterior uncertainty, while `bkt` has no separate confidence interval or calibration status field.
- **Student directory / authentication:** There is no `GET /api/students` endpoint or authentication; student identifiers are free-text strings.

## 6. Algorithm Comparison (Read-Only Dry Run)
- **Non-mutating comparison endpoint:** Add `POST /api/courses/{course}/compare` accepting the same `Create` payload (without `algorithm`) and returning, for each of `equal`, `priority`, `marginal`, and `dp` (and optionally the stateless baseline): `allocation` (`utility`, `unused`, `deferred`, `disruption`, `sessions`), server-measured `runtime_ms`, `constraint_violations`, and `utilization_pct`.
- **Recovery benchmark on current course input:** Optional dry-run parameter (e.g., `lost_minutes`) to evaluate recovery utility without writing multiple `StudyPlan` rows to SQLite.
- Currently, running a live comparison from the frontend calls `POST /api/courses/{course}/optimize` once per selected algorithm (which persists plan records) and reports client-measured round-trip time instead of server-only runtime.
