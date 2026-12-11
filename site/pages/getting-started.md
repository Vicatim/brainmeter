# Getting started

brainmeter runs on your computer. Your notes stay where they are; it only reads them and keeps its index in a local SQLite file.

## Option 1: the desktop app (macOS)

1. Download `brainmeter-<version>-macos-arm64.app.zip` (Apple silicon) or `-x64` (Intel) from the [releases page](https://github.com/Vicatim/brainmeter/releases/latest).
2. Unzip it and move `brainmeter.app` to *Applications*.
3. The app is not signed yet, so macOS blocks the first start. Open it once, then click **Open Anyway** in *System Settings → Privacy & Security* (older macOS: right click → *Open*), or run `xattr -dr com.apple.quarantine /Applications/brainmeter.app`.

The first start walks you through four steps: pick a notes folder (or the bundled examples), pick a model and test it, watch the first index build, and start with three questions taken from your own notes. Details: [Desktop app](desktop.md).

## Option 2: from source

Requirements: [Bun](https://bun.sh) 1.4 or newer.

```bash
git clone https://github.com/Vicatim/brainmeter.git && cd brainmeter
bun install
cp .env.example .env              # optional: NOTES_DIR, API keys
bun run start                     # builds the UI and serves everything on http://localhost:8787
```

Open <http://localhost:8787>. Without any model setup the server still starts: search falls back to an offline keyword embedder and the model list shows what is missing.

## Get a model

You need one model connection to get answers. Any of these works; see [Models](models.md) for details.

- **Local and free:** install [Ollama](https://ollama.com), then `ollama pull qwen3:4b` and `ollama pull nomic-embed-text` (better search).
- **Your Claude Code subscription:** if `claude` is installed and signed in, brainmeter uses it without an API key.
- **An API key:** Anthropic, OpenAI or any OpenAI-compatible endpoint.

## Ask

Type a question. Each answer shows:

- the **sources** it used (click one to open the note in Obsidian when the folder is a vault),
- the **input and output tokens** the model reported,
- how much smaller the prompt was than the same sections in raw Markdown, and than pasting the whole collection.

The *Compare* page shows a single note raw, compact and as a summary, and the prompt size of a question in both formats.

## Add new notes

The *Inbox* takes pasted text, a Markdown, text or PDF file, or a link. The model suggests a folder, title, tags and a summary; you edit them and see the exact file before anything is written. brainmeter never overwrites a file.
