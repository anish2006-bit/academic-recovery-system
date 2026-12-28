# Advanced backend checkpoint

A. Windows x64, 16 logical processors, 16.85 GB RAM, Intel Iris Xe, 16.89 GB disk free at inspection. Existing .venv uses Anaconda Python 3.13.5 despite the system launcher selecting 3.15. Use .venv/advanced for optional packages.

PyPI wheel metadata for cp313 Windows lists OR-Tools 9.15.6755, PyTorch 2.16.0, scikit-learn 1.10.0, NumPy 2.6.0 and SciPy 1.18.1. Sentence Transformers 6.3.0, Transformers 5.27.1 and LangGraph 1.3.6 publish universal wheels accepting 3.13. Wheel availability alone does not verify a working dependency combination. The base project venv contained none of these. System Anaconda packages remain separate.

Sources: [OR-Tools](https://pypi.org/project/ortools/), [LangGraph](https://pypi.org/project/langgraph/), [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2).

B. New solver uses a fixed break calendar, 15-minute blocks and mandatory global revision blocks after study. Only revision can make the entire problem infeasible. Deadlines constrain study. Exact search exhausts reachable allocation vectors, merging equivalent prefixes because time and prerequisites depend only on counts. No release dates means idle slots can be removed. CP-SAT uses millionths of utility, single worker, wall-time limit and relative scaled bound gap. Equal, priority and marginal are heuristics. Disruption counts absolute block changes by topic.

Original greedy ranks by exponential marginal gain with rate 1/minutes. The original benchmark explicitly used that same rate for marginal greedy, with identical feasibility and no timing constraints. The new rate test demonstrates divergent choices.

C. Run python -m experiments.study in the advanced environment. Seed 9327, 320 matched synthetic windows, 3 loss levels. New block policies share constraints. Legacy greedy and bounded DP lack this calendar and explicit revision so remain in experiments.benchmark. Reference CSV covers 40 small windows. CP-SAT returned OPTIMAL in all 40 with zero utility difference to exhaustive search. Study CSV repeats initial metrics per loss. JSON uses one initial observation per case, normal approximate 95% intervals and mean paired percentage differences excluding zero denominators. Recovery means combine all losses including infeasible cases with zero utility. Deadlines move earlier by lost minutes. Utilization includes mandatory revision. Learning-rate strata vary other inputs too. No student outcomes measured.

D. Real local all-MiniLM-L6-v2 ONNX (Apache 2.0, revision 1110a243fdf4706b3f48f1d95db1a4f5529b4d41) in .venv/advanced/minilm, tokenizer.json and onnx/model.onnx stored together. Use python -m experiments.retrieval_eval. Twelve synthetic passages with one relevant source per query. Cold passage cache per method, model load excluded. See retrieval.json. Optional cross-encoder tested with a mock only.

E. Optional adapters, disabled by default. Gemini only permits explicitly public input and cannot receive course prompts. Ollama requires a local model. Test fixtures and simulated HTTP responses cover validation and bounded retries. Real .env files are ignored. Only empty placeholders are force-added.

F. Bounded course evidence and history, extractive fallback, suspicious-chunk filtering, JSON prompt isolation and citation ID validation. Citation checks establish provenance only. They cannot prove every generated statement. No tools are available to the model.

G. Twelve task modes use mastery-based difficulty and optional explicit concept steps. Local cloze questions work without a generator. Rich explanations, derivations and generated questions require a configured local provider.

H. LangGraph and Python fallback share bounded typed transitions. Only explicit matching assessment, plan and recovery actions write records. Persistent history uses existing database services. Logs contain tool names only. Traversal state is per request and LangSmith tracing disabled.

Paired sensitivity: python -m experiments.sensitivity holds each scenario fixed and scales every topic rate by 0.5, 1 and 2. Marginal utility means 6.4572, 9.6612 and 13.2348. Zero violations in 2,880 synthetic allocations.

I. Six additive routes in AI_FRONTEND_HANDOFF.md. All prior paths and component schemas match e85aa17. Advanced suite 40 passed. Base suite 39 passed, optional CP-SAT skipped. pip check passed in the advanced environment. Ollama and Gemini HTTP responses tested with mocks, no live generation. No frontend changes required for existing clients. Next integration step is to point a development proxy at the isolated service on port 8002 and try /api/ai/status.

Frontend integration follow-up. Added 13 operations and extended existing course, document, graph, mastery, PYQ and search responses. Database upgrade uses new tables only. Advanced suite 44 passed. Base suite 43 passed with CP-SAT skipped. Prior routes, response references and property names checked against 1057413. See AI_FRONTEND_HANDOFF.md and BACKEND_LIMITATIONS.md. Existing servers were left running. Use the updated advanced interpreter for the legacy hybrid route.

Account and OCR phase. Added account-owned courses with expiring bearer sessions and an offline assignment command for legacy data. Added optional Windows OCR and checked an actual image-only synthetic scan. Excerpt matching and paired study item validation use simulated providers. Full suite 51 passed advanced, 50 passed and optional CP-SAT skipped in base. Existing response schema references preserved. Client authorization headers are required. See AUTH_HANDOFF.md, PROVIDER_SETUP.md and OCR_NOTES.md. No model downloaded or existing server restarted.
