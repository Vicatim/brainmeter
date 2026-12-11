import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Config } from "./config";
import { Store } from "./store";
import { hashEmbedder, ollamaEmbedder, type Embedder } from "./embed";
import { Library } from "./library";

export interface Brain { store: Store; embedder: Embedder; library: Library; settingsPath: string | null }

/**
 * Opens the index, picks the embedder and loads the folder settings. Shared by the
 * web server and the MCP server, so both see the same notes and the same index.
 * `log` receives human-readable messages (the MCP server sends them to stderr).
 */
export async function openBrain(cfg: Config, opts: { log?: (msg: string) => void; setupDone?: boolean } = {}): Promise<Brain> {
  const log = opts.log ?? ((m: string) => console.log(m));
  if (cfg.dbPath !== ":memory:") mkdirSync(dirname(cfg.dbPath), { recursive: true });
  const store = new Store(cfg.dbPath);
  let embedder: Embedder;
  if (process.env.EMBEDDER === "hash") embedder = hashEmbedder();
  else {
    const e = ollamaEmbedder(cfg.embedModel, cfg.ollamaUrl.replace(/\/$/, "") + "/api");
    try { await e.embed(["ping"]); embedder = e; } catch {
      log(`embedding model ${cfg.embedModel} not reachable (is Ollama running? ollama pull ${cfg.embedModel}); using keyword hashing instead`);
      embedder = hashEmbedder();
    }
  }
  // Settings live next to the database; NOTES_DIR (comma separated) seeds the folder list on first start.
  const settingsPath = cfg.dbPath === ":memory:" ? null : join(dirname(cfg.dbPath), "settings.json");
  const library = new Library(store, embedder, settingsPath, { folderPaths: cfg.notesDirs, setupDone: opts.setupDone });
  library.on((e) => {
    if (e.type === "index-done") {
      const r = e.result;
      if (r.added || r.removed || r.errors.length) log(`[${e.folder}] ${r.files} notes, ${r.added} new/changed, ${r.removed} removed, ${r.errors.length} errors (${e.ms} ms, ${embedder.id})`);
      for (const err of r.errors.slice(0, 5)) log(`  ${err.path}: ${err.error}`);
    }
    if (e.type === "index-error") log(`[${e.folder}] ${e.error}`);
  });
  return { store, embedder, library, settingsPath };
}
