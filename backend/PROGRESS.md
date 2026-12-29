# Backend checkpoint · 29 December 2026

## Completed

The existing backend includes account isolation, SQLite persistence, PDF extraction and optional Windows OCR, BM25 and local MiniLM search, topic graphs, exam analysis, mastery, scheduling, adaptive recovery and LangGraph workflows. The earlier synthetic benchmark covers 320 scenarios. See experiments/results/.

Recent backend commits, newest first

- 982f4a6 — UTC ICS downloads and versioned plan agendas with recovery cancellations.
- 13a850d — Cited LaTeX notes, formula sheets and worked examples. Optional offline Tectonic compilation.
- 288550f — Bounded recording uploads with optional local CPU int8 Faster-Whisper.
- 3f79b21 — Manual and authorized YouTube transcripts, timestamp storage, retrieval and recommendations.
- 4032f0f — Opt-in public Gemini tutoring, examples, quizzes and flashcards. Private course material stays local.
- c96200f — System certificate trust for Gemini. A public physics call previously returned HTTP 200 and the correct 12 N result.

- 85ba95e — Six synthetic OCR cases. Three exact matches, all three mathematical samples incorrect. See OCR_NOTES.md.
- 440cc18 — Four inactive local n8n workflows and simulated agenda tests.

## Verification and handoff

The advanced environment passed 60 tests in 50.530 seconds, including Windows OCR and API isolation. Run .venv\advanced\Scripts\python.exe -m unittest discover -s backend -t . -v from the root with ALLOW_CLOUD=0. The sandbox stalled at TestClient startup. The successful run was outside it. All four Node tests passed with simulated agenda data using node --test backend/n8n/workflows.test.mjs.

Root openapi.json generated from backend.main.app matches backend/openapi.generated.json byte for byte. See FINAL_FRONTEND_HANDOFF.md and n8n/README.md. Frontend and running servers remain independent.

## Remaining live checks

Keep backend/.env ignored. No new downloads or external calls were needed. Provider tests used simulations for Gemini, YouTube downloads and speech. Live authorized captions require an account-bound token. Faster-Whisper requires optional dependencies and local model weights (potentially several GB). PDF compilation needs offline Tectonic assets. Live n8n import and scheduling require a local instance and credential. Formula recognition remains unreliable. Review equations against original pages.
