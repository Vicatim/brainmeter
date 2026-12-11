# Desktop app

The desktop app is the same server and UI in a native window, built with [Tauri 2](https://tauri.app). Nothing else needs to be installed; a model connection is still up to you ([Models](models.md)).

## How it works

- The server is compiled into a single binary (`bun build --compile`) and started as a *sidecar* on port 8787 (or a free port if 8787 is taken), bound to `127.0.0.1`, so it is not reachable from other computers.
- A small loading page waits until the server answers, then the window shows the app.
- Indexing runs in the background: you can use the app while a large folder is still being indexed; progress shows in *Settings*.
- Closing the app stops the server. If the app crashes, the server notices and exits too.
- Links in answers and `obsidian://` source links open in your browser or in Obsidian.

## Where things are

| What | Path (macOS) |
|---|---|
| Index, settings, translations | `~/Library/Application Support/dev.brainmeter.app/` |
| Server log | `~/Library/Logs/dev.brainmeter.app/server.log` |

To start over, quit the app and move the data folder away.

## Finding Claude Code and Ollama

Apps started from the Finder do not get your shell's `PATH`. brainmeter adds the usual install folders (`/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.bun/bin`), so `claude` and `ollama` are found in typical setups. If your model list says Claude Code is missing although it is installed, check where `claude` lives with `which claude`.

## Build it yourself

Requirements: Bun, Rust (stable) and the Tauri CLI (`cargo install tauri-cli`).

```bash
bun install
bun run desktop        # → packages/desktop/src-tauri/target/release/bundle/macos/brainmeter.app
bun run desktop:dev    # debug build in a window
```

`packages/desktop/scripts/prepare.ts` builds the web UI, compiles the server for the current target and copies the UI, translations and example notes into the bundle.

## Not yet

- The app is not signed or notarized; macOS asks for confirmation on the first start.
- Windows and Linux builds are possible with Tauri but not tested yet.
