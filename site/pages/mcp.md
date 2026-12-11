# MCP server for coding agents

`packages/mcp` is an [MCP](https://modelcontextprotocol.io) server (stdio) over the same index and settings as the app. Coding agents such as Claude Code can look things up in your notes, and every result says what it costs in tokens.

It is read-only: it never writes notes or settings.

## Set up

```bash
claude mcp add brainmeter -- bun /path/to/brainmeter/packages/mcp/src/main.ts
```

Other MCP clients: command `bun`, arguments `["/path/to/brainmeter/packages/mcp/src/main.ts"]`.

It uses the folders configured in the app (or `NOTES_DIR`) and the index in `data/brain.sqlite` of the repository; set `BRAIN_DB` to use another index, for example the desktop app's (`~/Library/Application Support/dev.brainmeter.app/brain.sqlite`).

## Tools

| Tool | Returns |
|---|---|
| `search_notes` | the best matching sections (compact by default, `format: "raw"` optional) with numbered sources |
| `get_note` | one note as compact text, raw Markdown or its summary |
| `list_notes` | paths and titles with raw and compact token counts |
| `token_stats` | size of the collection: raw, compact, summaries |

Every result ends with a token line, for example:

```
tokens: 346 (compact) · raw sections 374 · whole collection 1,657 · saved 7.5% vs. raw, 79.1% vs. collection
```

Claude Code passes only a tool's structured content to the model, so the text is included there as well.
