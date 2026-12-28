# Outstanding integration requests

- Optional Windows OCR handles blank text layers. Handwriting and equation recognition remain unverified. See OCR_NOTES.md.
- Exam parsing offers safe predefined patterns. Arbitrary user-supplied regular expressions and reliable detection of unrecognized questions within continuation lines remain open.
- Diagnostic grading covers single-choice questions. Rubrics provide feedback. Free-response grading and calibration against observed outcomes remain open.
- Each account controls its own courses. Student labels inside an account are not separate logins. Recovery email, MFA and administrative roles remain outside this local build.
- BKT has no calibrated confidence interval. beta_sd describes the separate Beta model.
- The legacy greedy scheduler does not implement the same constraints as the four comparison methods. It remains available through /api/plan.
- Course settings support a single dashboard exam timestamp. Per-topic scheduling deadlines still use relative minutes. The frontend must explicitly translate countdowns and budgets into planning inputs.
