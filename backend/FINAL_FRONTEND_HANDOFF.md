# Academic Recovery frontend handoff

Use root openapi.json generated from backend.main.app. See AUTH_HANDOFF.md
for sign-in and FRONTEND_HANDOFF.md for existing study flows. All paths below
require Authorization with a Bearer session token. Use authenticated fetch for
downloads, check HTTP status before creating a blob and revoke object URLs.
On 401 sign in again. A 404 may indicate another account owns the resource.
Show validation detail for 422 and retain user input for retries.

## Tutoring and consent

Keep course questions on POST /api/courses/{course}/ai/tutor. Use the existing
local solver at POST /api/ai/solve for supported calculations. Generation
does not alter planning. Render model output as text and check mathematics.

Offer a separate public exercise form at POST /api/ai/public-tutor.
Show the exact question (1–500 characters) and public_passage (8–1600)
before submission. Never populate these fields from documents, accounts or
course history. Explain that Google receives both fields. Reset the unchecked
consent_public_gemini switch after each submission.

| task | UI |
| --- | --- |
| beginner, detailed, concepts, doubt, summary | Explanation |
| practice, diagnostic | Quiz with concealed answer |
| flashcards | Reveal answer on demand |
| formulas, derivation, numerical, mistake | Mathematics and corrections |

Only status generated indicates a model result. Display items[].content,
answer when present, and quotes against excerpt. Offline or failed requests
can return local exercises or only the passage. Display status and never
silently retry in the cloud. See PROVIDER_SETUP.md for server gates.

## Lecture library

Paths here follow /api/courses/{course}/lectures. Each successful POST
returns DocumentView. Refresh the document list after import.

* POST /transcript?source=Lecture1 accepts raw UTF-8 text/plain. Read a
  selected text, SRT or VTT file locally. Plain lines may begin with [01:23].
  Optional url associates a YouTube video. Keep 1–10000 chronological segments.
* POST /youtube accepts JSON with url, source and optional language (en).
  Only initiate on explicit selection. Backend YOUTUBE_CAPTION_TOKEN and
  YOUTUBE_ACCOUNT_ID must authorize that user. Offer manual import on 422
  or 503. Public playback alone does not grant caption download access.
* POST /recording?source=Lecture1 accepts raw application/octet-stream audio
  or video. Limit uploads to 100 MiB and three hours (413). Duration is
  checked after decoding. Show busy on 429 and local setup required on 503.
  Optional requirements-speech.txt and WHISPER_MODEL_DIR need a local
  CTranslate2 model with model.bin, tokenizer.json and config.json. Allow
  hundreds of MB to several GB depending on weights. Check size and license
  before installation. No automatic model download. The local transcript
  persists, while temporary media is closed after processing.
* GET /recommend?topic=Force&k=5 returns ranked hits (k from 1 to 20).
  page is a one-based segment index, start a word offset. Use nullable
  start_seconds and end_seconds for playback. Zero is a valid start.
  When video_id is present offer a user-clicked YouTube link with t set
  to whole seconds. Avoid loading remote players on page load.

## Revision and calendar downloads

GET /api/courses/{course}/revision?topic=Force&mode=notes&format=tex
also supports formulas and examples. Leave generate=false for extraction.
Keep page or time citations visible. For format=pdf the server needs
ENABLE_LOCAL_PDF=1 and Tectonic with cached assets. Fall back to TeX on 503.
Treat OCR equations as drafts and check the source page (OCR_NOTES.md).

Save the original plan start instant with its plan ID. Use URLSearchParams
to encode offsets such as 2027-03-20T10:00:00+05:30. Supply start_at to
both GET /api/plans/{plan_id}/agenda and /calendar.ics under the same plan.
Set exam_at on the course and reserve revision_minutes at optimization.
Render UTC instants in the user's timezone. After POST /api/plans/{plan_id}/recover
refresh both resources using the original start. Match event uid and sequence.
Missed and superseded entries are cancelled in ICS. Calendar imports are
snapshots and some clients require replacing an earlier import. See
n8n/README.md for local reports using the same agenda.
