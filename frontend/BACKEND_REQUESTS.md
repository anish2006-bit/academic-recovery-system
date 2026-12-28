# Backend Integration Status & Remaining Limitations

All course dashboard, document management, graph editing, PYQ filtering, diagnostic grading, student directory, read-only comparison, bearer authentication, optional Windows OCR (`ocr=true`), and citation quote validation contracts are implemented in the backend on port `8002` and integrated into the frontend.

## Remaining Limitations (from `backend/BACKEND_LIMITATIONS.md`)
- **Windows OCR:** Optional local OCR handles blank text layers only. Handwriting and equation layout recognition remain unverified; fractions, exponents, integrals, and matrices may be lost.
- **Exam parsing patterns:** Safe predefined patterns (`standard`, `parenthesized`, `numbered`) are supported; arbitrary user-supplied regular expressions and detecting unrecognized questions inside continuation lines remain open.
- **Diagnostic grading:** Covers single-choice questions with rubric feedback. Free-response grading and calibration against observed outcomes remain open.
- **Accounts & student labels:** Each account controls its own courses via in-memory 8-hour bearer sessions. Student labels inside an account are not separate logins. Recovery email, MFA, and administrative roles are outside this local build.
- **Legacy pre-cutover courses:** Existing courses are preserved unowned in SQLite and are not automatically assigned. Local administrators assign verified ownership via `python -m backend.assign_course <course_id> <username>`.
- **BKT uncertainty:** `bkt_calibrated` is reported as `false`; `beta_sd` describes the separate Beta posterior model.
- **Legacy baseline scheduler:** `/api/plan` remains public and stateless and does not enforce all constraints supported by the course optimizer or `/api/ai/solve`.
- **Single exam timestamp:** Course settings store one dashboard `exam_at` timestamp and `daily_minutes` budget; per-topic scheduling deadlines remain relative minutes.
- **AI generation provider:** Default generation is disabled (`provider: "disabled"`), so Ask/Tutor/Flashcards/Workflow return extractive passages without generated prose unless a local Ollama server or test provider is configured outside the browser.
