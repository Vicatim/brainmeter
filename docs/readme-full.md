<!-- Full README as of v0.3.1 (moved here 2026-12-14; the short README is in the repo root). Relative links point one level up. -->
# brainmeter

[![Release](https://img.shields.io/badge/release-v0.3.1-blue)](https://github.com/Vicatim/brainmeter/releases/tag/v0.3.1) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](../LICENSE) [![Changelog](https://img.shields.io/badge/changelog-0.3.1-lightgrey)](../CHANGELOG.md)

Ask questions to your own Markdown notes with a local or online model, and see what every answer costs in tokens.

Documentation: [vicatim.github.io/brainmeter](https://vicatim.github.io/brainmeter/) (source in `site/`, `bun run site` builds it).

![Demo: ask, switch to raw, compare](../docs/demo.gif)

Most "chat with your notes" tools hide what they send to the model. This one shows it: every answer lists its sources, the input and output tokens the model reported, and how much smaller the prompt was than the naive "paste everything" approach.

## Download

| Platform | File (on the [releases page](https://github.com/Vicatim/brainmeter/releases/latest)) | Status |
|---|---|---|
| macOS, Apple silicon | `brainmeter-<version>-macos-arm64.dmg` or `.app.zip` | tested |
| macOS, Intel | `brainmeter-<version>-macos-x64.dmg` or `.app.zip` | built by CI, same code as Apple silicon |
| Windows x64 | `brainmeter-<version>-windows-x64-setup.exe` or `.msi` | built by CI, not yet tested on real hardware – feedback welcome |
| Linux x64 | `brainmeter-<version>-linux-x64.AppImage` or `.deb` | built by CI, not yet tested on real hardware – feedback welcome |
| Obsidian plugin | `brainmeter-obsidian-<version>.zip` (or `main.js`, `manifest.json`, `styles.css`) | tested |
| From source | see [Quick start](#quick-start); runs anywhere Bun runs | unit tests run on macOS, Windows and Linux |

If you try the Windows or Linux build, please [open an issue](https://github.com/Vicatim/brainmeter/issues) whether it worked, with your OS version (and the server log, see [Desktop app](#desktop-app)).

**The macOS app is not signed yet**, so Gatekeeper blocks the first start ("brainmeter cannot be opened" or "is damaged"). Either:

- open it once, then go to *System Settings → Privacy & Security* and click **Open Anyway** (on older macOS: right click the app → *Open*), or
- remove the download flag in Terminal: `xattr -dr com.apple.quarantine /Applications/brainmeter.app`

**On Windows**, SmartScreen may warn about an unknown publisher: click *More info → Run anyway*. The app needs the WebView2 runtime, which Windows 10 and 11 normally have; the installer fetches it otherwise. **On Linux**, make the AppImage executable (`chmod +x brainmeter-*.AppImage`) or install the `.deb` with `sudo apt install ./brainmeter-*.deb`.

Check the download against `SHA256SUMS.txt` from the same release if you like: `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`.

## What it does

- **Indexes a folder of Markdown notes** into SQLite: each note is split at its headings, stored raw and in a compact format, and embedded for search.
- **Two-stage retrieval.** A short summary per note picks the relevant notes, then the best sections are ranked. Only those sections go to the model.
- **Compact format.** Frontmatter and tables become [TOON](https://github.com/toon-format/toon), emphasis, link targets, comments and blank lines are dropped, code blocks stay as they are.
- **Four model connections:** Ollama (local), Anthropic API, any OpenAI-compatible endpoint, and your installed **Claude Code** (`claude -p`, uses your own subscription; the app never logs in to Claude itself).
- **Token accounting per answer:** real usage from the model, the same prompt raw vs. compact, and the comparison with the whole vault. A compare page shows each note raw, compact and as a summary.
- **Several folders, kept up to date.** Add folders in Settings; each is watched and re-indexed when a note changes (only changed files are processed). For drives without file events there is a polling fallback (`BRAIN_POLL_SECONDS`).
- **Settings in the UI:** folders, default model, default context format, sections per question. Errors (missing folder, unreadable file, model down) are shown where they happen instead of failing silently.
- **Guided first start:** pick a notes folder (or the bundled examples), pick a model and test the connection, watch the first index build, start with three questions taken from your own notes.
- **Inbox for new information:** paste text, drop a Markdown/text/PDF file or enter a link. The model suggests folder, title, tags and a summary; you edit them and see the exact file before anything is written. Saving only ever creates a new file, never overwrites one.
- **Desktop app for macOS, Windows and Linux** (Tauri): the server runs inside the app, bound to your computer only, and stops when you quit.
- **Made for Obsidian vaults:** wiki links, embeds and callouts are understood, sources open the note in Obsidian, and an Obsidian plugin brings the chat into the sidebar.
- **MCP server for coding agents:** Claude Code and other agents search your notes read-only, with a token line under every result.
- **UI in English, German and Turkish**, and in any other language on demand: the connected model translates the missing texts once, they are stored locally and marked as machine-translated. Right-to-left languages (Arabic, Hebrew, Persian, Urdu) mirror the layout. Answers come in the language of the question, whatever language the notes are in; the UI language is the fallback when a question has no clear language (a keyword, code), or always, if you turn on *Always answer in the interface language* in Settings. Inbox summaries follow the same rule.

| Chat | Raw vs. compact |
|---|---|
| ![Chat with sources and token usage](../docs/screenshots/chat.png) | ![Raw vs. compact](../docs/screenshots/compare.png) |
| **Inbox** | **German UI, German answer from English notes** |
| ![Inbox with suggestion and preview](../docs/screenshots/inbox.png) | ![German UI](../docs/screenshots/chat-de.png) |

## Results

Measured on a private vault of 543 notes (1.59 M tokens) and on the example notes in this repo. Details: [`docs/messung-2026-12-10.md`](../docs/messung-2026-12-10.md) (format), [`docs/messung-je-frage-2026-12-11.md`](../docs/messung-je-frage-2026-12-11.md) (per question). Both reports are in German.

| | Tokens | Saving |
|---|---:|---:|
| Whole vault, raw | 1,589,731 | – |
| Whole vault, compact format | 1,457,706 | 8.3% |
| All summaries (the index) | 94,426 | 94.1% |
| One question, retrieved sections raw (avg. of 10) | 2,148 | 99.9% |
| One question, summaries + compact sections (avg. of 10) | 2,004 | 99.9% (6.7% vs. raw sections) |

With real usage reported by the model (qwen3:4b via Ollama, 10 questions on the example notes, each answered in both modes) the compact prompts used 9.8% fewer input tokens, with equivalent answers. On a 729-note copy of the vault the measured saving was 7.9%. In the 20-question eval (`examples/eval.json`) qwen3:4b answered 19/20 correctly with raw context and 20/20 with compact context ([report](../docs/eval-2026-12-11.md)).

The honest takeaway: **selection does the heavy lifting, the format adds a few percent on top.** TOON alone barely helps on text-heavy notes (tables shrank by 2.4%). Most of the format gain comes from dropping Markdown noise. Retrieval found the expected note for 9 of 10 questions; the compact format does not change which sections are picked.

## Quick start

Requirements: [Bun](https://bun.sh) 1.4+. Optional: [Ollama](https://ollama.com) for local models, Claude Code for the subscription connection.

```bash
bun install
cp .env.example .env              # set NOTES_DIR to your notes folder
ollama pull nomic-embed-text      # embeddings (optional, falls back to keyword hashing)
ollama pull qwen3:4b              # a small local chat model (optional)
bun run start                     # builds the UI and serves everything on http://127.0.0.1:8787
```

The server listens on `127.0.0.1` only, so nothing else on your network can reach it. It has no login; to open it to a network you trust (another device, a home server), set `HOST=0.0.0.0` in `.env`, and never expose it to the internet.

Without any model setup the server still starts: search uses an offline hashing embedder, and the model list shows what is missing.

### Desktop app

`packages/desktop` wraps the same server and UI in a [Tauri 2](https://tauri.app) window. The server is compiled into a single binary (`bun build --compile`) and started as a sidecar on port 8787 (another free port if that is taken), bound to `127.0.0.1`. Index, settings and translations live in the app's data folder, the server log next to it (`server.log`). Closing the app stops the server.

| | Data | Server log |
|---|---|---|
| macOS | `~/Library/Application Support/dev.brainmeter.app` | `~/Library/Logs/dev.brainmeter.app/server.log` |
| Windows | `%APPDATA%\dev.brainmeter.app` | `%LOCALAPPDATA%\dev.brainmeter.app\logs\server.log` |
| Linux | `~/.local/share/dev.brainmeter.app` | `~/.local/share/dev.brainmeter.app/logs/server.log` |

```bash
bun run desktop       # needs Rust; on macOS builds packages/desktop/src-tauri/target/release/bundle/macos/brainmeter.app
bun run desktop:dev   # same, as a debug build in a window
```

The app adds the usual install folders (`/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.bun/bin`; on Windows also the Ollama and npm folders) to its `PATH`, so it finds `claude` and `ollama` even though apps started from Finder or a desktop launcher have no shell `PATH`. The build is not signed yet; see [Download](#download) for the first start.

### Obsidian

brainmeter reads Obsidian vaults as they are: wiki links (`[[Note#Heading|alias]]`), embeds, callouts, `%%comments%%`, highlights, block ids, `aliases` and inline `#tags` are turned into plain text for the compact format. When a folder lies in a vault (it or a parent has `.obsidian/`), every source links to `obsidian://open`, so a click opens the note in Obsidian.

`packages/obsidian` is an Obsidian plugin (desktop) that asks the running brainmeter server from a sidebar:

```bash
bun run obsidian      # builds packages/obsidian/dist/{main.js,manifest.json,styles.css}
mkdir -p "<vault>/.obsidian/plugins/brainmeter" && cp packages/obsidian/dist/* "<vault>/.obsidian/plugins/brainmeter/"
```

![Sources with Obsidian links](../docs/screenshots/chat-obsidian.png)

Enable it under Settings → Community plugins, start the server (desktop app or `bun run start`), then run "brainmeter: Add this vault to brainmeter" once. The chat shows sources (click opens the note) and a token line per answer; "Ask about the selection" sends the selected text as a question. The server accepts cross-origin requests only from Obsidian (`app://obsidian.md`).

### Model connections

| Connection | Set in `.env` | Notes |
|---|---|---|
| Ollama | `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Thinking models (qwen3) are detected; their reasoning is kept out of the answer. |
| Claude Code | `CLAUDE_CLI_ENABLED=1` (default) | Runs `claude -p` without tools, MCP servers or session files. Claude Code adds its own system prompt, so reported input tokens are higher than the estimate. The cost it reports is the API-equivalent value. |
| Anthropic API | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Default model `claude-sonnet-5-5`. |
| OpenAI-compatible | `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI, OpenRouter, LM Studio, vLLM, … |

Default model: the Anthropic API if a key is set, otherwise Claude Code, otherwise the first local model. No prices are built in; set `MODEL_PRICES` if you want cost estimates for API models.

### Use your notes from coding agents (MCP)

`packages/mcp` is an MCP server (stdio) over the same index and settings as the web app. It is read-only and every result ends with a token line, so the agent sees what the context costs.

```bash
claude mcp add brainmeter -- bun /path/to/brainmeter/packages/mcp/src/main.ts
# other MCP clients: command "bun", args ["/path/to/brainmeter/packages/mcp/src/main.ts"]
```

| Tool | What it returns |
|---|---|
| `search_notes` | best matching sections (compact by default, `format: "raw"` optional) with numbered sources |
| `get_note` | one note as compact text, raw Markdown or its summary |
| `list_notes` | paths and titles with raw and compact token counts |
| `token_stats` | size of the collection: raw, compact, summaries |

Example result footer: `tokens: 346 (compact) · raw sections 374 · whole collection 1,657 · saved 7.5% vs. raw, 79.1% vs. collection`.
Set `NOTES_DIR` (or add folders in the web app) and optionally `BRAIN_DB` to choose the index; by default it uses `data/brain.sqlite` in the repo.

### Evaluate retrieval and answers

`examples/eval.json` has 20 questions with the note that should be found, keywords the answer must contain, and two questions the notes cannot answer.

```bash
bun run eval                                   # retrieval only: Hit@1, Hit@6, MRR, prompt sizes
bun run eval -- --model ollama:qwen3:4b        # also answers every question raw and compact and checks them
```

Use your own questions file with `bun run bench --notes <dir> --questions <file.json>`.

### CLI

```bash
bun run brain convert ./notes --report report.md      # measure raw vs. compact per format brick
bun run brain convert ./notes --out ./compact         # write compact notes + _summaries.md
bun run bench --notes ./notes --questions examples/questions.json [--model ollama:qwen3:4b]
```

## How it works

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
                       streamed answer + sources + token usage (AI SDK UI message stream)
```

| Package | What is inside |
|---|---|
| `packages/converter` | Compact format (TOON frontmatter and tables, slim Markdown), extractive summaries, token counter (`js-tiktoken`, o200k), measurement, `brain` CLI |
| `packages/server` | Hono API, SQLite index, vector search in plain TypeScript, retrieval, chat endpoint, providers (Vercel AI SDK + `claude -p` adapter), benchmark |
| `packages/web` | React + Vite, [assistant-ui](https://www.assistant-ui.com) chat, shadcn/ui-style components, Tailwind |
| `packages/mcp` | MCP server (stdio) with `search_notes`, `get_note`, `list_notes`, `token_stats` |
| `packages/obsidian` | Obsidian plugin: sidebar chat with sources and token line, "add this vault", ask about the selection |
| `packages/desktop` | Tauri 2 desktop app: the compiled server as a sidecar, a loading page, app icon |

Token counts in the UI are estimates with the o200k tokenizer except where marked "reported by the model". Claude uses a different tokenizer, so ratios are comparable but absolute numbers are not.

## Development

```bash
bun run test        # unit tests (converter, server, MCP, Obsidian client)
bun run e2e         # Playwright end-to-end tests (uses your installed Chrome)
bun run typecheck
bun run server      # API with watch mode
bun run web         # Vite dev server on :5173 (proxies /api)
```

Releases: `bun scripts/version.ts <x.y.z>` sets the version everywhere, add a `CHANGELOG.md` section, commit, tag `v<x.y.z>` and push the tag. The release workflow builds the desktop app for macOS (Apple silicon and Intel), Windows x64 and Linux x64 plus the Obsidian plugin and drafts a GitHub release; no build is signed yet.

The demo GIF is recorded with `bun packages/web/scripts/demo.ts` against a server that holds only the example notes (needs Chrome and ffmpeg).

## Built with coding agents

This project was built by Claude Code agents, coordinated by a human product owner through a small multi-agent setup: a "conductor" agent hands out work orders and reviews results, a builder agent implements them, and the owner decides at checkpoints.

What that looked like in practice:

- **Measure first.** Phase 1 was only the converter and a measurement on real notes. The agent reported that TOON saves far less than hoped (8% overall, 2% on tables) instead of hiding it, and the project's pitch moved from "TOON saves tokens" to "selection + compact format".
- **Small phases with reports.** Converter → server → UI → docs, each ending with tests, a commit and a short report with numbers.
- **Guard rails.** Private notes never enter the repo (only aggregate numbers, no file names), no API keys are read or logged, measurements on a disposable copy of the vault.
- **The agent tested its own UI** in a real browser, which caught two bugs that unit tests did not: a thinking model leaking its reasoning into answers, and follow-up questions where the model "corrected" earlier answers because it only saw the latest excerpts.

## Similar tools

Many good projects let you chat with your notes. A non-exhaustive list:

- [Khoj](https://khoj.dev): open-source AI assistant for your notes and documents, self-hosted or as a service, with Obsidian and Emacs integrations.
- [Reor](https://github.com/reorproject/reor): local-first desktop note app that links related notes and answers questions with local models.
- [Smart Connections](https://github.com/brianpetro/obsidian-smart-connections): Obsidian plugin that finds related notes through embeddings and offers chat over the vault.
- [Copilot for Obsidian](https://github.com/logancyang/obsidian-copilot): Obsidian plugin for chatting with your vault through many model providers, local ones included.
- [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm): desktop and Docker app for chatting with documents, with workspaces, agents and many model and vector-database backends.
- [Open WebUI](https://github.com/open-webui/open-webui): self-hosted web interface for local and online models, with document upload and retrieval.
- [GPT4All LocalDocs](https://docs.gpt4all.io/gpt4all_desktop/localdocs.html): the GPT4All desktop app indexes local folders and answers from them with local models.
- [Msty](https://msty.ai): desktop app for local and online models with knowledge stacks built from your files.
- [NotebookLM](https://notebooklm.google) (now Gemini Notebook): Google's hosted research notebook that answers from uploaded sources with citations.

## What's different here

- **Token and cost transparency per answer.** Every answer shows input and output tokens as reported by the model, the same prompt raw vs. compact, and the comparison with pasting the whole vault.
- **Honest measurement.** The numbers above come with the method and the raw reports: the format saves about 8 to 10%, selection about 99%. The project says which part does the work.
- **Claude Code subscription as a model, no API key.** The `claude -p` adapter uses the Claude Code you already have installed and signed in, without tools or MCP servers.
- **A UI that translates itself.** Ship three languages, let the model fill in any other one once, keep the result locally and mark it.
- **An MCP server with the same token accounting**, so coding agents can use the notes and see what each lookup costs.

## License

MIT
