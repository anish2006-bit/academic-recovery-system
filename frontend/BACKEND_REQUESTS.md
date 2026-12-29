# Backend Integration Status & Remaining Limitations

All 40 OpenAPI routes served by the advanced backend on port `8002` are integrated into the frontend, including bearer authentication, optional Windows OCR (`ocr=true`), citation quote validation, public-only consent-gated Gemini tutoring, timestamped lecture ingestion and recommendations, cited LaTeX/PDF revision exports, and UTC calendar agendas with `.ics` export.

## Remaining Limitations & Missing Contracts
- **Stored-page OCR editing:** No backend `PATCH` endpoint exists for editing extracted PDF page text or OCR formulas after ingestion. The Revision Exports tab provides a local-only draft correction and KaTeX preview scratchpad.
- **Windows OCR equation accuracy:** Optional local OCR handles blank text layers only. The synthetic Cambria Math benchmark (`experiments/results/ocr_academic.json`) matched 3/3 text lines and 0/3 equations accurately; exponents, integrals, and symbols may be lost.
- **Optional server dependencies:** Recording transcription (Faster-Whisper + `WHISPER_MODEL_DIR`), PDF compilation (`ENABLE_LOCAL_PDF=1` + cached Tectonic), YouTube caption import (`YOUTUBE_CAPTION_TOKEN` + `YOUTUBE_ACCOUNT_ID`), Ollama local generation, and Gemini public-only tutoring are gated server-side and return honest `503` or fallback status codes when unconfigured.
- **Exam parsing patterns:** Safe predefined patterns (`standard`, `parenthesized`, `numbered`) are supported; arbitrary user-supplied regular expressions remain out of scope.
- **Diagnostic grading:** Covers single-choice questions with rubric feedback. Free-response grading and calibration against observed outcomes remain open.
- **Accounts & student labels:** Each account controls its own courses via in-memory 8-hour bearer sessions. Student labels inside an account are not separate logins. Recovery email, MFA, and administrative roles are outside this local build.
- **Legacy pre-cutover courses:** Existing courses are preserved unowned in SQLite and are not automatically assigned. Local administrators assign verified ownership via `python -m backend.assign_course <course_id> <username>`.
- **BKT uncertainty:** `bkt_calibrated` is reported as `false`; `beta_sd` describes the separate Beta posterior model.
- **Single exam timestamp:** Course settings store one dashboard `exam_at` timestamp and `daily_minutes` budget; per-topic scheduling deadlines remain relative minutes.
- **n8n reminders:** Local workflows in `backend/n8n/` start inactive and require manual configuration of a Header Auth credential, plan ID, original `start_at`, and timezone (`Asia/Kolkata`).
