import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config";
import { createProviders, pickDefault } from "./providers";
import { createApp } from "./app";
import { openBrain } from "./bootstrap";
import { Locales } from "./locales";

const cfg = loadConfig();
// BRAIN_SETUP_DONE=1 skips the first-start setup (used by tests and headless installs).
const { store, embedder, library, settingsPath } = await openBrain(cfg, { setupDone: process.env.BRAIN_SETUP_DONE === "1" });
if (!library.settings.folders.length) console.log("no note folders yet: add one in the UI (Settings) or set NOTES_DIR");
// BRAIN_INDEX_IN_BACKGROUND=1 (desktop app): answer requests right away, progress arrives via /api/events.
if (process.env.BRAIN_INDEX_IN_BACKGROUND === "1") void library.indexAll();
else await library.indexAll();
library.syncWatchers();
library.startPolling(Number(process.env.BRAIN_POLL_SECONDS ?? 0));

const providers = createProviders(cfg);
const models = await providers.list();
const defaultModel = process.env.DEFAULT_MODEL || (pickDefault(models) ?? `ollama:${cfg.ollamaModel}`);
// Shipped UI languages in /locales; machine-translated ones next to the database.
// Without a database file (BRAIN_DB=:memory:) translations go to a temporary folder.
const localeDir = settingsPath ? join(dirname(cfg.dbPath), "locales") : mkdtempSync(join(tmpdir(), "brain-locales-"));
// BRAIN_RESOURCES points to bundled files (desktop app): <dir>/locales, <dir>/web, <dir>/examples/notes.
const res = (rel: string, repoRel: string) => (process.env.BRAIN_RESOURCES ? join(process.env.BRAIN_RESOURCES, rel) : fileURLToPath(new URL(repoRel, import.meta.url)));
const locales = new Locales(res("locales", "../../../locales"), localeDir);
const examplesDir = res("examples/notes", "../../../examples/notes");
const app = createApp({ store, embedder, providers, defaultModel, library, locales, examplesDir: existsSync(examplesDir) ? examplesDir : undefined });

// Serve the built web UI (packages/web/dist) when it exists: one process for everything.
const webDist = res("web", "../../web/dist");
if (existsSync(webDist)) {
  app.get("*", async (c) => {
    const path = new URL(c.req.url).pathname;
    const file = Bun.file(join(webDist, normalize(path).replace(/^(\.\.[/\\])+/, "")));
    if (!path.startsWith("/api/") && path !== "/" && (await file.exists())) return new Response(file);
    return new Response(Bun.file(join(webDist, "index.html")), { headers: { "content-type": "text/html; charset=utf-8" } });
  });
}

const shutdown = () => { library.close(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
// BRAIN_EXIT_WITH_STDIN=1: the parent (desktop app) holds our stdin; when it goes away, so do we.
if (process.env.BRAIN_EXIT_WITH_STDIN === "1") {
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);
  process.stdin.resume();
}

// Listens on 127.0.0.1 unless HOST says otherwise: there is no login, so the network is opt-in.
export default { port: cfg.port, hostname: cfg.host, fetch: app.fetch, idleTimeout: 120 };
console.log(`brainmeter server on http://${cfg.host === "0.0.0.0" || cfg.host === "::" ? "localhost" : cfg.host}:${cfg.port} (default model ${defaultModel})${cfg.host === "127.0.0.1" || cfg.host === "localhost" || cfg.host === "::1" ? "" : ` · reachable from the network (HOST=${cfg.host}), no login`}`);
