# Backend Integration Status & Remaining Limitations

All previously requested course dashboard, document management, graph editing, PYQ filtering, diagnostic grading, student directory, and read-only comparison contracts are now implemented in the backend on port `8002` and integrated into the frontend.

## Remaining Limitations (from `backend/BACKEND_LIMITATIONS.md`)
- **OCR:** Image-only PDFs still require a text layer. Empty pages within readable PDFs are retained and flagged.
- **Exam parsing patterns:** Safe predefined patterns (`standard`, `parenthesized`, `numbered`) are supported; arbitrary user-supplied regular expressions and detecting unrecognized questions inside continuation lines remain open.
- **Diagnostic grading:** Covers single-choice questions with rubric feedback. Free-response grading and calibration against observed student outcomes remain open.
- **Student accounts & auth:** `GET /api/students` returns previously used local identifiers. Accounts, authentication, and access control are outside this local development build.
- **BKT uncertainty:** `bkt_calibrated` is reported as `false`; `beta_sd` describes the separate Beta posterior model, not a calibrated BKT interval.
- **Legacy baseline scheduler:** `/api/plan` remains available for the stateless interleaved baseline and does not enforce all constraints supported by the course optimizer or `/api/ai/solve`.
- **Single exam timestamp:** Course settings store one dashboard `exam_at` timestamp and `daily_minutes` budget; per-topic scheduling deadlines remain relative minutes.
- **AI generation provider:** Default generation is disabled (`provider: "disabled"`), so Ask/Tutor/Workflow return extractive passages without fabricated answers until a local Ollama server or explicit test provider is configured.
