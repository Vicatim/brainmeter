# Getting started

brainmeter runs on your computer. Your notes stay where they are; it only reads them and keeps its index in a local SQLite file.

## Option 1: the desktop app

Download the file for your system from the [releases page](https://github.com/Vicatim/brainmeter/releases/latest):

| Platform | File | Status |
|---|---|---|
| macOS, Apple silicon | `brainmeter-<version>-macos-arm64.dmg` or `.app.zip` | tested |
| macOS, Intel | `brainmeter-<version>-macos-x64.dmg` or `.app.zip` | built by CI, same code as Apple silicon |
| Windows x64 | `brainmeter-<version>-windows-x64-setup.exe` or `.msi` | built by CI, not yet tested on real hardware – feedback welcome |
| Linux x64 | `brainmeter-<version>-linux-x64.AppImage` or `.deb` | built by CI, not yet tested on real hardware – feedback welcome |

None of the builds is signed yet, so the system asks before the first start:

- **macOS:** open the app once, then click **Open Anyway** in *System Settings → Privacy & Security* (older macOS: right click → *Open*), or run `xattr -dr com.apple.quarantine /Applications/brainmeter.app`.
- **Windows:** SmartScreen warns about an unknown publisher; click *More info → Run anyway*. The app uses the WebView2 runtime that Windows 10 and 11 normally have.
- **Linux:** `chmod +x brainmeter-*.AppImage` and start it, or `sudo apt install ./brainmeter-*.deb`.

Tried it on Windows or Linux? Please [open an issue](https://github.com/Vicatim/brainmeter/issues) and say whether it worked.

The first start walks you through four steps: pick a notes folder (or the bundled examples), pick a model and test it, watch the first index build, and start with three questions taken from your own notes. Details: [Desktop app](desktop.md).

## Option 2: from source

Requirements: [Bun](https://bun.sh) 1.4 or newer.

```bash
git clone https://github.com/Vicatim/brainmeter.git && cd brainmeter
bun install
cp .env.example .env              # optional: NOTES_DIR, API keys
bun run start                     # builds the UI and serves everything on http://127.0.0.1:8787
```

Open <http://127.0.0.1:8787>. The server listens on `127.0.0.1` only, so nothing else on your network can reach it. It has no login; to open it to a network you trust (another device, a home server), set `HOST=0.0.0.0` in `.env`, and never expose it to the internet.

Without any model setup the server still starts: search falls back to an offline keyword embedder and the model list shows what is missing.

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

## Languages

- **Interface:** English, German and Turkish are built in. For any other language pick *Other language…* in the language menu, enter its code (`fr`, `ar`, `ja` …) and click *Translate with …*: the connected model translates the missing texts once, they are stored locally and marked as machine-translated. Right-to-left languages (Arabic, Hebrew, Persian, Urdu) mirror the layout.
- **Answers** come in the language of your question, whatever language the notes are in. The interface language is only the fallback when a question has no clear language (a keyword, a name, code). To always get answers in the interface language, turn on *Always answer in the interface language* in *Settings*. Inbox titles and summaries follow the same rule.

## Add new notes

The *Inbox* takes pasted text, a Markdown, text or PDF file, or a link. The model suggests a folder, title, tags and a summary; you edit them and see the exact file before anything is written. brainmeter never overwrites a file.
