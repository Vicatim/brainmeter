# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [0.3.1] - 2026-12-11

Answer language, right-to-left layout, and the server listens on this computer only by default.

### Security
- The server listens on `127.0.0.1` by default (before: all interfaces). It has no login, so the network is now opt-in: `HOST=0.0.0.0` opens it. The desktop app already bound to `127.0.0.1`. A test starts the real server and checks that it is not reachable via the computer's network address.

### Answer language
- Answers come in the language of the question by default; the UI language is only the fallback when the question has no clear language (a keyword, a name, code, a few characters).
- New setting *Always answer in the interface language* (off by default; texts in English, German and Turkish).
- Inbox titles and summaries follow the same rule: the language of the text, the UI language as fallback (or always, with the setting).

### UI
- Right-to-left languages (Arabic, Hebrew, Persian, Urdu and others): the page gets `dir="rtl"` once the language is mostly translated, and the layout uses logical CSS (`ms-`/`pe-`/`text-end`/`border-s`, `padding-inline-start`), so it mirrors as a whole.

## [0.3.0] - 2026-12-11

Windows and Linux builds.

### Desktop app
- Release builds for Windows x64 (NSIS `-setup.exe`, `.msi`) and Linux x64 (`.AppImage`, `.deb`) next to macOS; the server sidecar is compiled per platform (`bun-windows-x64`, `bun-linux-x64`).
- Platform status: macOS tested; Windows and Linux built by CI, not yet tested on real hardware (feedback welcome).
- The app's `PATH` is built per platform (Windows: `;` separator, Ollama and npm folders); on Windows the server starts without a console window.

### Cross-platform
- Note paths are `/`-separated on every OS (also on Windows), so ids, sources and Obsidian links stay the same.
- `.gitattributes` keeps LF line endings on Windows checkouts.
- CI runs the unit tests on Ubuntu, macOS and Windows; types, end-to-end tests, plugin and site build on Ubuntu.

### Documentation
- Download tables with platform status in the README, on the getting-started and desktop pages; data and log folders for all three systems.

## [0.2.0] - 2026-12-11

Desktop app, Obsidian support and release builds.

### Desktop app (`packages/desktop`)
- Tauri 2 app for macOS: the server runs as a compiled sidecar (`bun build --compile`) on port 8787 (a free port if that is taken), bound to `127.0.0.1`; a loading page waits for `/api/health`.
- Data in the app data folder, server log in the app log folder; the server stops with the app (also on a crash, through a stdin pipe).
- Extended `PATH` so Claude Code and Ollama are found when the app is started from Finder.

### Obsidian
- Converter understands Obsidian syntax: wiki links with headings and aliases, embeds (attachments dropped, embedded notes kept as a reference), `%%comments%%`, `==highlights==`, block ids and callouts.
- Summaries list `aliases` and fall back to inline `#tags`.
- Folders inside an Obsidian vault (the folder or a parent has `.obsidian/`) are detected; sources link to `obsidian://open`, the settings show the vault.
- The desktop app hands `obsidian://` and web links to the system instead of navigating away.
- Obsidian plugin (`packages/obsidian`, desktop): chat in the sidebar against the local server, sources open the note, token line per answer, commands "Add this vault to brainmeter" and "Ask about the selection".
- Server sends CORS headers for the Obsidian app origin only.

### Releases
- GitHub Actions: CI (unit, types, end-to-end, plugin build) and a release workflow that builds the macOS app for Apple silicon and Intel (`.app.zip`, `.dmg`) and the Obsidian plugin, then drafts a GitHub release with checksums.
- Documentation site (`site/`, GitHub Pages): getting started, models, desktop app, Obsidian, MCP, how it works.
- `scripts/version.ts` sets one version in every package, the Tauri app, the plugin manifest and the README; `scripts/release-notes.ts` prints a CHANGELOG section.

### Server
- `HOST`, `BRAIN_INDEX_IN_BACKGROUND` and `BRAIN_EXIT_WITH_STDIN` for embedding the server in other apps; `SIGTERM` closes the index cleanly.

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

[0.3.1]: https://github.com/Vicatim/brainmeter/releases/tag/v0.3.1
[0.3.0]: https://github.com/Vicatim/brainmeter/releases/tag/v0.3.0
[0.2.0]: https://github.com/Vicatim/brainmeter/releases/tag/v0.2.0
[0.1.0]: https://github.com/Vicatim/brainmeter/releases/tag/v0.1.0
