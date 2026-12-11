# Desktop app

The desktop app is the same server and UI in a native window, built with [Tauri 2](https://tauri.app). Nothing else needs to be installed; a model connection is still up to you ([Models](models.md)).

## How it works

- The server is compiled into a single binary (`bun build --compile`) and started as a *sidecar* on port 8787 (or a free port if 8787 is taken), bound to `127.0.0.1`, so it is not reachable from other computers.
- A small loading page waits until the server answers, then the window shows the app.
- Indexing runs in the background: you can use the app while a large folder is still being indexed; progress shows in *Settings*.
- Closing the app stops the server. If the app crashes, the server notices and exits too.
- Links in answers and `obsidian://` source links open in your browser or in Obsidian.

## Platforms

| Platform | Download | Status |
|---|---|---|
| macOS, Apple silicon | `.dmg`, `.app.zip` | tested |
| macOS, Intel | `.dmg`, `.app.zip` | built by CI, same code as Apple silicon |
| Windows x64 | `-setup.exe` (NSIS), `.msi` | built by CI, not yet tested on real hardware – feedback welcome |
| Linux x64 | `.AppImage`, `.deb` | built by CI, not yet tested on real hardware – feedback welcome |

The unit tests run on macOS, Windows and Linux for every change. If you try a Windows or Linux build, please [open an issue](https://github.com/Vicatim/brainmeter/issues) with your OS version and the server log, whether it worked or not.

## Where things are

| | Index, settings, translations | Server log |
|---|---|---|
| macOS | `~/Library/Application Support/dev.brainmeter.app/` | `~/Library/Logs/dev.brainmeter.app/server.log` |
| Windows | `%APPDATA%\dev.brainmeter.app\` | `%LOCALAPPDATA%\dev.brainmeter.app\logs\server.log` |
| Linux | `~/.local/share/dev.brainmeter.app/` | `~/.local/share/dev.brainmeter.app/logs/server.log` |

To start over, quit the app and move the data folder away.

## Finding Claude Code and Ollama

Apps started from the Finder or a Linux desktop launcher do not get your shell's `PATH`. brainmeter adds the usual install folders (`/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.bun/bin`; on Windows `%LOCALAPPDATA%\Programs\Ollama` and `%APPDATA%\npm`), so `claude` and `ollama` are found in typical setups. If your model list says Claude Code is missing although it is installed, check where `claude` lives with `which claude` (Windows: `where claude`).

## Build it yourself

Requirements: Bun, Rust (stable) and the Tauri CLI (`cargo install tauri-cli`). On Linux also the WebKitGTK packages from the [Tauri prerequisites](https://tauri.app/start/prerequisites/); on Windows the Microsoft C++ build tools.

```bash
bun install
bun run desktop        # macOS → packages/desktop/src-tauri/target/release/bundle/macos/brainmeter.app
bun run desktop:dev    # debug build in a window
```

`packages/desktop/scripts/prepare.ts` builds the web UI, compiles the server for the current target and copies the UI, translations and example notes into the bundle.

## Not yet

- No build is signed or notarized; macOS and Windows ask for confirmation on the first start.
- Windows and Linux builds come from CI and have not been tested on real hardware yet.
- No ARM builds for Windows and Linux yet.
