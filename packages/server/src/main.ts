import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config";
import { Store } from "./store";
import { hashEmbedder, ollamaEmbedder, type Embedder } from "./embed";
import { createProviders, pickDefault } from "./providers";
import { createApp } from "./app";
import { Library } from "./library";
import { Locales } from "./locales";

const cfg = loadConfig();
if (cfg.dbPath !== ":memory:") mkdirSync(dirname(cfg.dbPath), { recursive: true });
const store = new Store(cfg.dbPath);

async function pickEmbedder(): Promise<Embedder> {
  if (process.env.EMBEDDER === "hash") return hashEmbedder();
  const e = ollamaEmbedder(cfg.embedModel, cfg.ollamaUrl.replace(/\/$/, "") + "/api");
  try { await e.embed(["ping"]); return e; } catch {
    console.warn(`embedding model ${cfg.embedModel} not reachable (is Ollama running? ollama pull ${cfg.embedModel}); using keyword hashing instead`);
    return hashEmbedder();
  }
}

const embedder = await pickEmbedder();
// Settings live next to the database; NOTES_DIR (comma separated) seeds the folder list on first start.
const settingsPath = cfg.dbPath === ":memory:" ? null : join(dirname(cfg.dbPath), "settings.json");
// BRAIN_SETUP_DONE=1 skips the first-start setup (used by tests and headless installs).
const library = new Library(store, embedder, settingsPath, { folderPaths: cfg.notesDirs, setupDone: process.env.BRAIN_SETUP_DONE === "1" });
library.on((e) => {
  if (e.type === "index-done") {
    const r = e.result;
    if (r.added || r.removed || r.errors.length) console.log(`[${e.folder}] ${r.files} notes, ${r.added} new/changed, ${r.removed} removed, ${r.errors.length} errors (${e.ms} ms, ${embedder.id})`);
    for (const err of r.errors.slice(0, 5)) console.warn(`  ${err.path}: ${err.error}`);
  }
  if (e.type === "index-error") console.error(`[${e.folder}] ${e.error}`);
});
if (!library.settings.folders.length) console.log("no note folders yet: add one in the UI (Settings) or set NOTES_DIR");
await library.indexAll();
library.syncWatchers();
library.startPolling(Number(process.env.BRAIN_POLL_SECONDS ?? 0));

const providers = createProviders(cfg);
const models = await providers.list();
const defaultModel = process.env.DEFAULT_MODEL || (pickDefault(models) ?? `ollama:${cfg.ollamaModel}`);
// Shipped UI languages in /locales; machine-translated ones next to the database.
// Without a database file (BRAIN_DB=:memory:) translations go to a temporary folder.
const localeDir = settingsPath ? join(dirname(cfg.dbPath), "locales") : mkdtempSync(join(tmpdir(), "brain-locales-"));
const locales = new Locales(fileURLToPath(new URL("../../../locales", import.meta.url)), localeDir);
const examplesDir = fileURLToPath(new URL("../../../examples/notes", import.meta.url));
const app = createApp({ store, embedder, providers, defaultModel, library, locales, examplesDir: existsSync(examplesDir) ? examplesDir : undefined });

// Serve the built web UI (packages/web/dist) when it exists: one process for everything.
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) {
  app.get("*", async (c) => {
    const path = new URL(c.req.url).pathname;
    const file = Bun.file(join(webDist, normalize(path).replace(/^(\.\.[/\\])+/, "")));
    if (!path.startsWith("/api/") && path !== "/" && (await file.exists())) return new Response(file);
    return new Response(Bun.file(join(webDist, "index.html")), { headers: { "content-type": "text/html; charset=utf-8" } });
  });
}

process.on("SIGINT", () => { library.close(); process.exit(0); });

export default { port: cfg.port, fetch: app.fetch, idleTimeout: 120 };
console.log(`second-brain server on http://localhost:${cfg.port} (default model ${defaultModel})`);
