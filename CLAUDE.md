# Notes for coding agents

brainmeter: ask questions to Markdown notes with local or online models and show the tokens of every answer. Bun workspace, MIT.

## Layout
- `packages/converter`: compact format (TOON frontmatter/tables, slim Markdown), summaries, token counter, `brain` CLI.
- `packages/server`: Hono API, SQLite index (`bun:sqlite`), vector search in TypeScript, library (folders, watcher, settings), providers (AI SDK + `claude -p`), inbox, UI translations, `bench.ts`.
- `packages/mcp`: read-only MCP server (stdio) over the same index; tool results carry their text in `structuredContent` too (Claude Code passes only that to the model).
- `packages/web`: React + Vite + assistant-ui, shadcn/ui-style components; Playwright tests in `packages/web/e2e`.
- `packages/obsidian`: Obsidian plugin; `src/client.ts` (stream parser, API) has no Obsidian imports and is unit tested against `createApp`; `bun run obsidian` builds `dist/`.
- `packages/desktop`: Tauri 2 app; `scripts/prepare.ts` compiles the server as sidecar and copies `web`, `locales`, `examples/notes` into `src-tauri/resources` (read via `BRAIN_RESOURCES`).
- `site/`: documentation site (`pages/*.md` + `landing.html`, rendered with `Bun.markdown`; the build fails on broken links); `bun run site`, deployed by `.github/workflows/pages.yml`.
- `locales/`: shipped UI languages (`en.json` is the base; every key needs the same `{placeholders}` in all files).
- `examples/`: self-written example notes, `questions.json`, `eval.json`.

## Commands
- `bun run test` (unit), `bun run e2e` (Playwright, installed Chrome), `bun run typecheck`, `bun run start`.
- `bun run desktop` (macOS .app, needs Rust), `bun run desktop:dev`.
- `bun run eval [-- --model <id>]`, `bun run bench --notes <dir> --questions <file>`.

## Rules
- Never commit real notes, API keys or `.env`; only `.env.example`.
- New UI text: add the key to `locales/en.json`, `de.json` and `tr.json` (a unit test checks this).
- The inbox must never overwrite files and must not write without the user's confirmation.
- Tests create their data in temporary folders.
- Private notes for a local setup can go in `CLAUDE.local.md` (ignored by git).
