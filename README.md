# brainmeter

[![Release](https://img.shields.io/badge/release-v0.3.1-blue)](https://github.com/Vicatim/brainmeter/releases/tag/v0.3.1) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE) [![Changelog](https://img.shields.io/badge/changelog-0.3.1-lightgrey)](CHANGELOG.md)

Ask questions to your own Markdown notes with a local or online model, and see what every answer costs in tokens: sources, the tokens the model reported, and how much smaller the prompt was than pasting everything.

![Demo: ask, switch to raw, compare](docs/demo.gif)

## Download

[Releases](https://github.com/Vicatim/brainmeter/releases/latest):
- macOS: `.dmg`/`.app.zip` (tested).
- Windows: `.msi`/`-setup.exe`.
- Linux: `.AppImage`/`.deb`.
- Obsidian plugin: `.zip`.

Windows and Linux are built by CI and not yet tested on real hardware; feedback welcome. No build is signed yet; see [Getting started](https://vicatim.github.io/brainmeter/getting-started.html) for the first start.

## Quick start (from source)

```bash
bun install
bun run start        # http://127.0.0.1:8787
```

Models: Ollama (local), Claude Code (`claude -p`), the Anthropic API or any OpenAI-compatible endpoint. The server listens on 127.0.0.1 only and has no login (`HOST` opens it).

## More

- Documentation: [vicatim.github.io/brainmeter](https://vicatim.github.io/brainmeter/): desktop app, Obsidian, MCP server, how it works, measurements
- Full README (features, results, development): [docs/readme-full.md](docs/readme-full.md)
- Tests: `bun run test`, `bun run e2e`, `bun run typecheck`

## License

MIT
