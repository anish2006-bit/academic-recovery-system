# Installation

## Supported baseline

The baseline instructions target Windows, Python 3.12 and Node.js 22. The
repository CI currently tests Python 3.13. The backend requirements are
version-ranged rather than fully locked; use the checked-in frontend lockfile
for repeatable Node dependency installation. Advanced features use separate
optional requirements.

Use an existing virtual environment if one is already active. Do not install
packages or modify environments while backend, frontend, or evaluation processes
are running.

## Clone or open the project

Open PowerShell or Windows Terminal and change to a project directory:

```powershell
Set-Location C:\Users\<name>\Documents
git clone <repository-url> recovery-dev
Set-Location recovery-dev
```

If a Git bundle or extracted copy is being used, open the repository root and
continue. The repository root is the directory containing `backend/`,
`frontend/`, `experiments/`, `start.cmd`, and `README.md`.

## Baseline backend

The simplest setup uses `start.cmd`:

```powershell
.\start.cmd
```

It creates `.venv` with Python 3.12, installs the baseline requirements, runs
all discovered unittest modules, and starts Uvicorn on
`http://127.0.0.1:8000`. Interactive API documentation is available at
`http://127.0.0.1:8000/docs`.

For a manual setup:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
python -m unittest discover -v
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

If PowerShell script activation is blocked, activate the environment from Command
Prompt:

```bat
.venv\Scripts\activate.bat
```

Stop the server with `Ctrl+C`.

## Advanced backend

The advanced backend adds LangGraph, OR-Tools CP-SAT, optional ONNX components,
and optional AI integrations. Use a separate environment where possible:

```powershell
py -3.12 -m venv .venv\advanced
.\.venv\advanced\Scripts\Activate.ps1
python -m pip install -r backend\requirements-advanced.txt
python -m unittest discover -s backend -t . -v
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8002
```

The frontend is configured to connect to port 8002. The baseline and advanced
backends implement the same application module; do not start two instances
against the same local SQLite file if simultaneous writes are expected.

The repository's existing checkpoint reports 60 advanced tests passing in one
successful local run. Test counts are not a replacement for running the suite
in the current environment.

## Frontend

The frontend is independent of backend setup:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
npm.cmd run typecheck
npm.cmd test -- --run
npm.cmd run build
```

The Vite development server listens on `127.0.0.1:5173` and proxies `/api`
requests to `http://127.0.0.1:8002`. The frontend README also documents this
connection. If the backend uses port 8000, update the Vite proxy in
`frontend/vite.config.ts` and coordinate the change with the frontend developer.

## Database

The default database URL is `sqlite:///recovery.sqlite3`, resolved from the
repository process working directory. SQLAlchemy creates missing tables on
startup. Existing `recovery.sqlite3` and `recovery.sqlite3.bak` files are local
application artifacts and should not be committed.

A separate SQLite database can be configured with `DATABASE_URL` in the process
environment. Do not edit or print `.env` files during setup, and do not record
database URLs containing credentials.

Example with a Windows environment variable:

```powershell
$env:DATABASE_URL = "sqlite:///C:/Users/<name>/data/recovery.sqlite3"
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

The configured database path must be writable. SQLite foreign keys are enabled
for SQLite connections.

## Optional local retrieval

Install the advanced requirements plus:

```powershell
python -m pip install -r backend\requirements-ml.txt
```

Place a MiniLM ONNX bundle in `.venv\advanced\minilm\` with `tokenizer.json` and
`model.onnx`, or set `LOCAL_EMBEDDINGS` to a local sentence-transformers model
directory. Set `LOCAL_RERANKER` only if a local reranker directory is available.
The retrieval implementation only uses local model directories.

Dense retrieval requires both the optional packages and a local model. BM25
retrieval works without model weights.

## Optional Windows OCR

Windows OCR requires:

- a compatible Windows OCR language pack;
- permission to execute `backend\windows_ocr.ps1`;
- trusted PDF input;
- the advanced or baseline environment from which the server runs.

OCR is requested with `ocr=true` in PDF extraction calls. Native text is retained
first. Blank or text-free pages are passed to the local Windows OCR process.

The synthetic OCR evaluation should be run from the advanced environment:

```powershell
.\.venv\advanced\Scripts\python.exe -m experiments.ocr_academic
```

This evaluation uses synthetic academic text and does not establish real-course
accuracy.

Equation recognition is not currently reliable. Review OCR formulas against
the original PDF.

## Optional speech transcription

Install speech dependencies only if local recording transcription is required:

```powershell
python -m pip install -r backend\requirements-speech.txt
```

Faster-Whisper model weights are downloaded or configured separately and can use
several gigabytes of storage. Provider tests may use simulations; live speech
requires verifying the local model and runtime.

## Optional providers

Provider configuration is read from allowlisted process environment variables;
the backend may also load allowed settings from `backend/.env`, with existing
process values taking precedence. Do not print, commit, or document credential
values. Cloud generation is disabled unless explicitly enabled. The provider
implementation distinguishes:

- disabled provider;
- local Ollama when the requested model is present on the loopback service;
- optional remote provider configuration;
- opt-in public tutoring.

### Local Ollama

Install Ollama separately and download a model before starting the backend. The
example below selects a small local model; model availability, memory use,
generation quality and latency depend on the machine. Keep Ollama bound to
loopback and configure its service for local-only operation. Ollama must be
running at `127.0.0.1:11434`; the backend checks that the requested model is
available before using it.

```powershell
ollama pull qwen2.5:1.5b
$env:AI_PROVIDER = "ollama"
$env:OLLAMA_MODEL = "qwen2.5:1.5b"
```

Start the backend from the same PowerShell session so it inherits these
settings. `GET /api/ai/status?probe=true` checks local provider availability.
Treat generated explanations and arithmetic as unverified. For Gemini setup
and its public-only consent boundary, see [provider setup](../backend/PROVIDER_SETUP.md).

Live provider calls are not required for baseline tests or planning.

## Optional n8n

The repository includes inactive JSON workflow templates under `backend/n8n/`.
They require a self-hosted n8n instance and a local bearer credential. Import
the templates manually, then verify loopback URLs and timezone settings.

The workflows do not need to be activated for API or frontend operation.
Workflow details and restrictions are documented in `backend/n8n/README.md`.

## OpenAPI contract

After backend schema changes, generate the contract from `backend.main.app`.
The root `openapi.json` is the canonical generated contract:

```powershell
python -c "import json; from pathlib import Path; from backend.main import app; Path('openapi.json').write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False) + '\n', encoding='utf-8')"
```

Do not expose or commit environment secrets when sharing API documentation.

## Verification

Run the backend CI checks from the repository root. `pytest` is installed
separately because it is not part of the application requirements:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m pip install pytest
.\.venv\Scripts\python.exe -m pytest -v
```

Run the frontend checks using the lockfile, then the n8n workflow tests:

```powershell
cd frontend
npm.cmd ci
npm.cmd test -- --run
npm.cmd run typecheck
npm.cmd run build
cd ..
node backend\n8n\workflows.test.mjs
```

The GitHub Actions workflow runs backend tests on Python 3.13 and frontend
checks on Node 22. The backend requirements use version ranges and no Python
lockfile is checked in, so a fresh install may resolve newer compatible
packages. Report environment and dependency versions with benchmark timings.
