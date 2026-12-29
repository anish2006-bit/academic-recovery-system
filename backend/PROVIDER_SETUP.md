# Optional generation on Windows

No generator is required for retrieval, cloze exercises or scheduling. Default startup makes no cloud inference calls. The example environment file is a list of placeholders and is not automatically loaded. The backend loads backend/.env on startup, independent of the working directory. Use one KEY=value per line. Blank entries are ignored and existing process variables take precedence. Restart after editing. Keep ALLOW_CLOUD=0 to disable cloud calls.

## Ollama

The [Qwen2.5 1.5B model](https://ollama.com/library/qwen2.5:1.5b) is a 986 MB quantized download, separate from the [Windows Ollama runtime](https://ollama.com/download/windows). Its size makes it a candidate for this i5 laptop. Only 1.18 GiB RAM was free during inspection. Free several GiB before testing and monitor memory use. Assume CPU inference. Mathematical correctness and throughput have not been measured.

After explicit approval and runtime installation, set OLLAMA_NO_CLOUD=1 in the Ollama service environment and restart Ollama for that setting to apply. See [local-only mode](https://docs.ollama.com/faq). Keep the listener on loopback. The first command below downloads the model. Skip it until approved.

```powershell
ollama pull qwen2.5:1.5b
$env:AI_PROVIDER = 'ollama'
$env:OLLAMA_MODEL = 'qwen2.5:1.5b'
```

Launch the backend from that PowerShell session. After sign-in, GET /api/ai/status?probe=true checks the local model list. Generation requires a matching local model and uses 127.0.0.1:11434. The adapter rejects reported remote models. Test a short course question first. Treat explanations and arithmetic as unverified.

## Gemini

The [Gemini API key guide](https://ai.google.dev/gemini-api/docs/api-key) describes project credentials. Do not enable billing. Confirm free-tier availability separately before using any public prompt. Keep ALLOW_CLOUD=0 and GEMINI_FREE_TIER_CONFIRMED=0 until the project owner confirms billing is disabled. An authorized public-only test requires AI_PROVIDER=gemini, ALLOW_CLOUD=1, GEMINI_MODEL=gemini-3.1-flash-lite, GEMINI_FREE_TIER_CONFIRMED=1, and GEMINI_API_KEY injected through a backend secret manager. Never put a key in frontend variables, shell history, source code or chat.

POST /api/ai/public-tutor requires consent_public_gemini=true for each public request. Course endpoints always mark prompts private and cannot send material to Gemini. The previous public physics verification succeeded. Automated tests simulate Gemini. After editing backend/.env, restart the API on port 8002. The launcher will reuse a running API with its old settings. Set ALLOW_CLOUD=0 and restart to disable cloud access.
