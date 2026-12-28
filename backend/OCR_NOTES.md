# Local OCR and mathematical notation

Add ?ocr=true to POST /api/pages or &ocr=true to a new PDF upload with source. Native text is extracted first. Windows PowerShell 5.1 passes only pages without readable text to the Windows OCR engine after rendering them with Windows.Data.Pdf. PDF bytes are piped to the local process in memory. Page numbers stay one-based and the original page response shape is unchanged.

A matching Windows OCR language pack and permission to run the repository script are required. Local OCR failures return 503 and a 90-second timeout returns 504. A page may still be empty. Previously ingested duplicate bytes reuse the stored record. Enabling OCR does not silently replace earlier pages. Only process trusted PDFs.

The Windows test renders an English phrase as a JPEG and embeds it on page 2 of a PDF. It checks recognition and page location. Mixed text preservation is separately tested with a simulated recognizer. These tests establish no accuracy rate for real coursework.

## Equation recognition

[Windows OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine) supplies text lines. Fractions, exponents, integral limits and matrix layout can be lost. Do not display OCR output as verified LaTeX. [LaTeX-OCR](https://github.com/lukas-blecher/LaTeX-OCR) is a possible local image-to-LaTeX candidate for individual cropped equations. Its repository lists an MIT license. Check model weight licenses and sizes separately before use. It was neither installed nor evaluated.

An evaluation should use labeled formula crops plus page coordinates, compare normalized LaTeX and rendered output, and record errors by layout. Handwritten and printed equations need separate test sets.
