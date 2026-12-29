# Local OCR and mathematical notation

Both PDF endpoints accept up to 100,000,000 bytes and 500 pages. The backend
streams the upload to a temporary local file and removes it after the request.
Two uploads can run per process. Documents exceeding 10 million extracted
characters or 100,000 chunks need to be split locally. Use trusted PDFs.

Native text is extracted page by page. Windows OCR runs by default on pages
with content but no extracted text. It also checks pages with up to 15 words
and a large image or substantial drawing data. This heuristic can miss some
figures. New OCR lines supplement the native text. Check mathematical symbols
against the original. Use ocr=false for native text alone. Nothing is sent to
a remote model.

A Windows OCR language pack and permission to run the local PowerShell script
are required. Each batch contains at most ten pages with a 90-second timeout.
If no text can be retained, unavailable OCR returns 503 and timeout returns
504. Blank-only uploads return 422. Readable pages remain usable on partial
failure. Empty pages retain their one-based positions and have no chunks.
Re-uploading the same PDF with OCR can fill previously empty pages in place.
Upload responses include ocr_pages and warnings for that extraction. The
stateless preview includes per-page OCR indicators and warnings when relevant.

For progress, send a fresh UUIDv4 as X-Pdf-Job on the PDF POST and the same
header on GET /api/pdf-progress. Only counts and the processing stage are
available during that request. This works with the single-process launcher.

The Windows test renders an English phrase as a JPEG and embeds it on page 2 of a PDF. It checks recognition and page location. Mixed text preservation is separately tested with a simulated recognizer. These tests establish no accuracy rate for real coursework.

## Equation recognition

[Windows OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine) supplies text lines. Fractions, exponents, integral limits and matrix layout can be lost. Do not display OCR output as verified LaTeX. [LaTeX-OCR](https://github.com/lukas-blecher/LaTeX-OCR) is a possible local image-to-LaTeX candidate for individual cropped equations. Its repository lists an MIT license. Check model weight licenses and sizes separately before use. It was neither installed nor evaluated.

An evaluation should use labeled formula crops plus page coordinates, compare normalized LaTeX and rendered output, and record errors by layout. Handwritten and printed equations need separate test sets.

## Printed sample results

Run `.venv\advanced\Scripts\python.exe -m experiments.ocr_academic` on Windows.
The saved synthetic benchmark in experiments/results/ocr_academic.json compares
trimmed output on page 2 with six clean Cambria Math strings. The sentence,
exam question and units matched exactly. All three equation samples failed.
The exponent in mc² disappeared, the integral became f with baseline digits,
and Δ became A with a flattened negative exponent. Character similarity can
therefore hide a change in mathematical meaning.

Keep a page reference and require visual review before using these formulas.
Simple text replacement cannot distinguish a baseline 2 from a superscript
after layout has been lost. These six results do not estimate accuracy on
real scans, handwriting or multi-line expressions.
