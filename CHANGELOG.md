# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-11

First public release.

### Converter (`packages/converter`)
- Compact format for Markdown notes: frontmatter and tables as TOON, slim Markdown (no emphasis, link targets, comments, rules or blank lines), code blocks unchanged.
- Extractive summary per note (title, tags, section outline, first sentences) used as a search index.
- Token counter (`js-tiktoken`, o200k) and per-brick measurement; `brain convert` CLI with Markdown reports.

### Server (`packages/server`)
- Hono API with a SQLite index (`bun:sqlite`) and vector search in plain TypeScript; embeddings via Ollama (`nomic-embed-text`) with an offline hashing fallback.
- Two-stage retrieval: summaries pick notes, then sections are ranked.
- Streaming chat endpoint (AI SDK UI message stream) with sources and token usage: model-reported tokens, raw vs. compact prompt, comparison with the whole collection.
- Model connections: Ollama, Anthropic API, any OpenAI-compatible endpoint, and the installed Claude Code (`claude -p`, uses the user's own subscription, can be switched off).
- Several note folders, file watching with debounce, polling fallback, settings file, per-file error reporting, server-sent events for index progress.
- Inbox: import text, Markdown, text or PDF files and links; the model proposes folder, title, tags and summary; notes are written only after confirmation and never overwrite existing files.
- Benchmark and eval (`bun run bench`, `bun run eval`) with Hit@1, MRR and answer accuracy.

### UI (`packages/web`)
- React + Vite + assistant-ui chat with source chips, token and cost display per answer and session totals.
- Model picker, compact/raw switch, compare page (note raw vs. compact vs. summary, prompt size per question), settings page.
- Guided first start: notes folder, model with connection test, first index with progress, three questions from the user's notes.

### Internationalization
- UI in English, German and Turkish (`locales/`).
- Any other language on demand: the connected model translates missing texts once; they are stored locally and marked as machine-translated.
- Answers follow the UI language.

### MCP (`packages/mcp`)
- Read-only MCP server (stdio) over the same index: `search_notes`, `get_note`, `list_notes`, `token_stats`, each result with a token line.

[0.1.0]: https://github.com/Vicatim/brainmeter/releases/tag/v0.1.0
