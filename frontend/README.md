# Academic Recovery — Frontend

React 19 + TypeScript + Vite + Tailwind CSS v4 frontend for the **Academic Recovery** adaptive study planning, retrieval, tutoring, lecture indexing, and revision workspace.

## Prerequisites
- Node.js and `npm.cmd` (Windows)
- Advanced backend running at `http://127.0.0.1:8002`:
  ```powershell
  .venv\advanced\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
  ```

## Scripts
```powershell
cd frontend
npm.cmd install
npm.cmd run dev        # Starts Vite dev server on http://127.0.0.1:5173 with /api proxy to :8002
npm.cmd run typecheck  # Strict TypeScript check
npm.cmd test           # Vitest + React Testing Library suite
npm.cmd run build      # Type-check + production bundle into dist/
```

If `npm.cmd install` reports `UNABLE_TO_VERIFY_LEAF_SIGNATURE` on Windows behind a system root CA, set `$env:NODE_OPTIONS="--use-system-ca"` before installing.

## Implemented Features
- **Authentication & Isolation:** Register, login, logout (`204`), 8-hour expiry timer, and global `401` reset. Bearer tokens live in memory only.
- **Dashboard & Courses:** Exam countdown (`exam_at`), daily study budget, course create/rename/delete, saved plans, and topic overview.
- **Document Library:** PDF upload with duplicate detection and optional Windows OCR (`ocr=true`), metadata edits, extracted page/chunk viewer, MiniLM hybrid search, and stateless local `/api/pages` reader.
- **Lectures & Timestamps:** Manual `.txt`/`.srt`/`.vtt` transcript ingestion, server-gated YouTube caption import with manual fallback, optional Faster-Whisper recording upload (100 MiB / 3h), and ranked topic timestamp links (external YouTube links open only on user click; no embedded players on load).
- **Revision Exports & OCR Review:** Cited `.tex` preview/download (`notes`, `formulas`, `examples`), optional Tectonic `.pdf` download with `503` fallback to `.tex`, measured OCR equation limitations (`3/3` text lines exact, `0/3` equations accurate), and a local-only formula draft review scratchpad.
- **Knowledge Graph, PYQ & Mastery:** Interactive zoom/pan DAG with prerequisite rationales, PYQ filters and extraction diagnostics, uncalibrated BKT + Beta mastery estimates, and diagnostic question auto-grading.
- **Planner, Calendar & Algorithms:** Contiguous optimization (`equal`, `priority`, `marginal`, `dp`), adaptive recovery, read-only algorithm comparison, stateless `/api/ai/solve`, UTC study calendar with versioned `sequence`/`uid` tracking, `.ics` export, and automatic recovery refresh using the original `start_at`.
- **AI Tutor & Public Gemini Opt-In:** Course-grounded Ask, 12-task Tutor & Flashcards (hidden answers, verified provenance quotes), Workflow runner, safe KaTeX math rendering (`trust: false`), and an isolated Public Exercise form (`POST /api/ai/public-tutor`) that never prefills course data and resets `consent_public_gemini` unchecked after every submission.
- **Guide & Automation:** Optional dependency availability overview and local n8n setup guidance from `backend/n8n/README.md`.

## Verification Summary
- `npm.cmd run typecheck`: passed (0 errors)
- `npm.cmd test`: 11 test files, 32 tests passed
- `npm.cmd run build`: succeeded (`dist/assets/index-Bhu4b-ue.js`, 835.39 kB / 226.67 kB gzip)
- Live desktop (`1280x800`) and mobile (`375x812`) E2E against `http://127.0.0.1:5173` -> `:8002`: passed with zero console errors and only the expected HTTP `503` on unconfigured Tectonic PDF export.

## Privacy & Limitations
- All `/api` requests proxy exclusively to `http://127.0.0.1:8002`.
- Fonts (`@fontsource`) and KaTeX assets are bundled locally (zero external CDN requests).
- Only non-sensitive plan `start_at` timestamps are stored in `localStorage`; bearer tokens stay in memory only.
- See `frontend/BACKEND_REQUESTS.md` for honest limitations and optional server-gated dependencies.
