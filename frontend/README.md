# Academic Recovery — Frontend

React + TypeScript + Vite + Tailwind CSS frontend for the **Academic Recovery** deterministic study planner and local PDF syllabus reader.

## Prerequisites
- Node.js & `npm.cmd` (Windows)
- Local backend API running at `http://127.0.0.1:8000` (run `start.cmd` from the repository root)

## Scripts
```powershell
cd frontend
npm.cmd install
npm.cmd run dev        # Starts Vite dev server on http://127.0.0.1:5173 with /api proxy
npm.cmd run typecheck  # Strict TypeScript check
npm.cmd test           # Vitest + React Testing Library suite
npm.cmd run build      # Type-check + production bundle into dist/
```

> If `npm.cmd install` reports `UNABLE_TO_VERIFY_LEAF_SIGNATURE` on Windows behind a system root CA, set `$env:NODE_OPTIONS="--use-system-ca"` before running `npm.cmd install`.

## Design & Privacy Guarantees
- All API calls proxy exclusively through `/api` to `http://127.0.0.1:8000`.
- Fonts are bundled locally via `@fontsource` (zero external CDN requests).
- No paid APIs, external AI calls, or cloud uploads.
- Uploaded PDF bytes and extracted text stay in memory only and are never persisted to browser storage.
