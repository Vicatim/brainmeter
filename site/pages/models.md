# Models

brainmeter talks to four kinds of model connections. Pick the default in *Settings*; the model menu above the chat switches per question.

| Connection | Configure | Notes |
|---|---|---|
| Ollama (local) | `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Free, offline. Thinking models such as qwen3 are detected; their reasoning stays out of the answer. |
| Claude Code | installed `claude` CLI, `CLAUDE_CLI_ENABLED=1` (default) | Uses your own subscription through `claude -p`, without tools, MCP servers or session files. brainmeter never logs in to Claude itself. |
| Anthropic API | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Default model `claude-sonnet-5-5`. |
| OpenAI-compatible | `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI, OpenRouter, LM Studio, vLLM and others. |

The default model is the Anthropic API if a key is set, otherwise Claude Code, otherwise the first local model.

## Embeddings

Search uses `nomic-embed-text` through Ollama when it is available (`ollama pull nomic-embed-text`). Without it, brainmeter falls back to a keyword hashing embedder that works offline; results are less precise but nothing breaks.

## Token numbers

- **Reported by the model:** input and output tokens as the provider returns them. Claude Code adds its own system prompt, so its input numbers are higher than the estimate. The cost it reports is the API-equivalent value.
- **Estimated:** prompt sizes raw vs. compact and the whole-collection baseline are counted with the o200k tokenizer (`js-tiktoken`). Other models use other tokenizers, so the ratios are comparable while absolute numbers differ.
- **Cost:** no prices are built in. Set `MODEL_PRICES` (JSON, USD per million tokens per model id) to see cost estimates for API models.

## Settings reference

| Variable | Default | Meaning |
|---|---|---|
| `NOTES_DIR` | – | Comma-separated folders that seed the folder list on the first start. |
| `BRAIN_DB` | `data/brain.sqlite` | Index file; settings and translations live next to it. |
| `PORT` / `HOST` | `8787` / all interfaces | Where the server listens. The desktop app binds to `127.0.0.1`. |
| `BRAIN_POLL_SECONDS` | `0` | Re-index every n seconds, for drives without file events. |
| `EMBEDDER` | – | `hash` forces the offline embedder. |
| `DEFAULT_MODEL` | – | Overrides the automatic choice, e.g. `ollama:qwen3:4b`. |
