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
console.log(`brainmeter server on http://localhost:${cfg.port} (default model ${defaultModel})`);
