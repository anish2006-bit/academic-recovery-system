# Outstanding integration requests

- OCR remains deferred. Image-only PDFs need a text layer. Empty pages within readable PDFs are retained.
- Exam parsing offers safe predefined patterns. Arbitrary user-supplied regular expressions and reliable detection of unrecognized questions within continuation lines remain open.
- Diagnostic grading covers single-choice questions. Rubrics provide feedback. Free-response grading and calibration against observed outcomes remain open.
- The student directory lists previously used identifiers. Accounts, authentication and access controls remain outside this local development build.
- BKT has no calibrated confidence interval. beta_sd describes the separate Beta model.
- The legacy greedy scheduler does not implement the same constraints as the four comparison methods. It remains available through /api/plan.
- Course settings support a single dashboard exam timestamp. Per-topic scheduling deadlines still use relative minutes. The frontend must explicitly translate countdowns and budgets into planning inputs.
