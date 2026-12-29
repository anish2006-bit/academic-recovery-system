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

The generated backend/openapi.generated.json includes the new routes. Targeted tests passed for the recent commits. The last full suite predates these changes (51 advanced passes, 50 base passes and one optional skip). The new public tutor, YouTube access and speech paths used simulated providers. Live speech, authorized caption downloads and PDF compilation are unverified.

## Environment

Windows, Python 3.13.5, i5-1340P, integrated Intel Iris Xe and about 16 GB RAM. Use .venv/advanced/Scripts/python from the repository root with backend/requirements-advanced.txt. Local MiniLM is in .venv/advanced/minilm. Keep frontend files, running servers and root openapi.json untouched. See AUTH_HANDOFF.md and PROVIDER_SETUP.md.

Keep backend/.env private and ignored. Public Gemini requires server opt-in, GEMINI_FREE_TIER_CONFIRMED=1, gemini-3.1-flash-lite and per-request consent. No billing or model downloads. YouTube needs authorized caption access or manual text. Speech needs requirements-speech.txt and existing WHISPER_MODEL_DIR weights. Tectonic and n8n were not found.

## Pending and next steps

1. Review and commit the untracked experiments/ocr_academic.py and experiments/results/ocr_academic.json. Windows OCR exactly matched 3 of 6 clean synthetic samples. All three mathematical notation samples had errors. Equation recognition remains unresolved.
2. Create four inactive local n8n workflow JSON files and setup instructions using the authenticated plan agenda. The backend/n8n directory is empty. No external messaging.
3. Complete backend/FINAL_FRONTEND_HANDOFF.md, including optional configuration, consent and timestamp semantics. Verify the combined API contract, isolation and full suite when work resumes.
