# How it works

```
notes/*.md ──► converter ──► compact note + summary + sections
                                   │
                              embeddings (nomic-embed-text or hashing)
                                   │
                         SQLite (bun:sqlite), vectors in memory
                                   │
question ──► summaries pick notes ──► best sections ──► prompt (raw or compact)
                                                          │
                                   Ollama · Claude Code · Anthropic · OpenAI-compatible
                                                          │
                       streamed answer + sources + token usage
```

## Indexing

Each note is split at its headings. Every section is stored twice, as written and in the compact format, and embedded for search. A short extractive summary per note (title, aliases, tags, outline, first sentences) is embedded too. Only changed files are processed again; folders are watched for changes.

## Two-stage retrieval

1. The question is compared with the **summaries** to pick the most relevant notes.
2. Within those notes the **sections** are ranked, and the best ones go into the prompt.

## Compact format

- Frontmatter and tables become [TOON](https://github.com/toon-format/toon), a compact notation for structured data.
- Emphasis, link targets, HTML comments, horizontal rules and blank lines are dropped; Obsidian syntax is reduced to its readable part ([details](obsidian.md)).
- Code blocks stay exactly as they are.

## Results

Measured on a private vault of 543 notes (1.59 M tokens) and on the example notes in the repository.

| | Tokens | Saving |
|---|---:|---:|
| Whole vault, raw | 1,589,731 | – |
| Whole vault, compact format | 1,457,706 | 8.3% |
| All summaries (the index) | 94,426 | 94.1% |
| One question, retrieved sections raw (avg. of 10) | 2,148 | 99.9% |
| One question, summaries + compact sections (avg. of 10) | 2,004 | 99.9% (6.7% vs. raw sections) |

With usage reported by the model (qwen3:4b, 10 questions, each answered in both modes) compact prompts used 9.8% fewer input tokens, with equivalent answers. In the 20-question eval qwen3:4b answered 19/20 correctly with raw context and 20/20 with compact context.

**Selection does the heavy lifting; the format adds a few percent on top.** TOON alone barely helps on text-heavy notes (tables shrank by 2.4%); most of the format gain comes from dropping Markdown noise.

## Measure your own notes

```bash
bun run brain convert ./notes --report report.md     # raw vs. compact per format element
bun run bench --notes ./notes --questions questions.json [--model ollama:qwen3:4b]
bun run eval -- --model ollama:qwen3:4b              # Hit@1, MRR and answer accuracy on the examples
```

## Packages

| Package | Contents |
|---|---|
| `packages/converter` | compact format, summaries, token counter, `brain` CLI |
| `packages/server` | Hono API, SQLite index, vector search in TypeScript, retrieval, chat, providers, inbox, translations |
| `packages/web` | React + Vite + assistant-ui chat, compare page, settings, inbox |
| `packages/mcp` | MCP server for coding agents |
| `packages/obsidian` | Obsidian plugin |
| `packages/desktop` | Tauri desktop app |
