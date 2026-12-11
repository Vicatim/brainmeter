import { existsSync, mkdirSync, readFileSync, statSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { Embedder } from "./embed";
import type { IndexResult, Store } from "./store";
import type { Mode } from "./context";

export interface Folder { path: string; label: string }
export interface Settings {
  folders: Folder[];
  /** Sections sent to the model per question. */
  topK: number;
  /** Notes pre-selected by their summaries. */
  topNotes: number;
  mode: Mode;
  defaultModel: string | null;
  watch: boolean;
  /** The first-start setup was finished or skipped. */
  setupDone: boolean;
  /** Answers (and inbox summaries) always in the UI language instead of the language of the question. */
  answerInUiLanguage: boolean;
}

export type LibraryEvent =
  | { type: "index-start"; folder: string }
  | { type: "index-progress"; folder: string; done: number; total: number }
  | { type: "index-done"; folder: string; result: IndexResult; ms: number }
  | { type: "index-error"; folder: string; error: string }
  | { type: "settings"; settings: Settings };

export const DEFAULT_SETTINGS: Settings = { folders: [], topK: 6, topNotes: 4, mode: "compact", defaultModel: null, watch: true, setupDone: false, answerInUiLanguage: false };

export class SettingsError extends Error {}

/** Unique, path-safe label for a folder ("notes", "notes-2", …). */
export function labelFor(path: string, taken: Set<string>): string {
  const base = (basename(resolve(path)) || "notes").replace(/[^\p{L}\p{N}._-]+/gu, "-").toLowerCase() || "notes";
  let label = base;
  for (let i = 2; taken.has(label); i++) label = `${base}-${i}`;
  return label;
}

/**
 * The set of note folders: settings on disk, indexing (one run at a time),
 * file watching with debounce, and events for the UI.
 */
export class Library {
  settings: Settings;
  private watchers = new Map<string, FSWatcher>();
  private poller: ReturnType<typeof setInterval> | null = null;
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private queue: Promise<unknown> = Promise.resolve();
  private vaults = new Map<string, string | null>();
  private listeners = new Set<(e: LibraryEvent) => void>();
  indexing = new Set<string>();
  progress = new Map<string, { done: number; total: number }>();
  lastRun: { at: string; folder: string; result?: IndexResult; error?: string } | null = null;

  constructor(
    readonly store: Store,
    readonly embedder: Embedder,
    readonly settingsPath: string | null,
    initial: Partial<Settings> & { folderPaths?: string[] } = {},
  ) {
    const fromDisk = settingsPath && existsSync(settingsPath) ? (JSON.parse(readFileSync(settingsPath, "utf8")) as Partial<Settings>) : null;
    const base = { ...DEFAULT_SETTINGS, ...initial, ...(fromDisk ?? {}) };
    if (!fromDisk && initial.folderPaths?.length) {
      const taken = new Set<string>();
      base.folders = initial.folderPaths.map((p) => { const label = labelFor(p, taken); taken.add(label); return { path: resolve(p), label }; });
    }
    delete (base as { folderPaths?: string[] }).folderPaths;
    this.settings = base as Settings;
  }

  on(fn: (e: LibraryEvent) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(e: LibraryEvent) { for (const fn of this.listeners) { try { fn(e); } catch { /* listener errors are not ours */ } } }

  private save() {
    if (!this.settingsPath) return;
    mkdirSync(dirname(this.settingsPath), { recursive: true });
    writeFileSync(this.settingsPath, JSON.stringify(this.settings, null, 2) + "\n");
  }

  /**
   * Validates and applies a settings change. Removed folders are dropped from the
   * index right away; new folders are queued for indexing (progress comes as events,
   * `idle()` waits for it).
   */
  async update(patch: Partial<Omit<Settings, "folders">> & { folders?: (string | Folder)[] }): Promise<Settings> {
    const next: Settings = { ...this.settings };
    if (patch.topK !== undefined) next.topK = clampInt(patch.topK, 1, 20, "topK");
    if (patch.topNotes !== undefined) next.topNotes = clampInt(patch.topNotes, 1, 20, "topNotes");
    if (patch.mode !== undefined) { if (patch.mode !== "raw" && patch.mode !== "compact") throw new SettingsError("mode must be raw or compact"); next.mode = patch.mode; }
    if (patch.defaultModel !== undefined) next.defaultModel = patch.defaultModel || null;
    if (patch.watch !== undefined) next.watch = !!patch.watch;
    if (patch.setupDone !== undefined) next.setupDone = !!patch.setupDone;
    if (patch.answerInUiLanguage !== undefined) next.answerInUiLanguage = !!patch.answerInUiLanguage;
    let added: Folder[] = [], removed: Folder[] = [];
    if (patch.folders) {
      const taken = new Set<string>();
      const folders: Folder[] = [];
      for (const f of patch.folders) {
        const path = resolve(typeof f === "string" ? f : f.path);
        if (folders.some((x) => x.path === path)) continue;
        let st;
        try { st = statSync(path); } catch { throw new SettingsError(`folder not found: ${path}`); }
        if (!st.isDirectory()) throw new SettingsError(`not a folder: ${path}`);
        const existing = this.settings.folders.find((x) => x.path === path);
        const label = existing?.label ?? labelFor(path, new Set([...taken, ...this.settings.folders.map((x) => x.label)]));
        taken.add(label);
        folders.push({ path, label });
      }
      added = folders.filter((f) => !this.settings.folders.some((x) => x.path === f.path));
      removed = this.settings.folders.filter((x) => !folders.some((f) => f.path === x.path));
      next.folders = folders;
    }
    this.settings = next;
    this.vaults.clear();
    this.save();
    for (const f of removed) { this.unwatch(f); this.store.removePrefix(f.label); }
    this.emit({ type: "settings", settings: this.settings });
    for (const f of added) void this.indexFolder(f);
    this.syncWatchers();
    return this.settings;
  }

  /** Index runs are queued so two runs never write at the same time. */
  indexFolder(folder: Folder): Promise<IndexResult | null> {
    const run = async () => {
      if (!this.settings.folders.some((f) => f.path === folder.path)) return null;
      this.indexing.add(folder.label);
      this.emit({ type: "index-start", folder: folder.label });
      const t = Date.now();
      try {
        let lastEmit = 0;
        const result = await this.store.index(folder.path, this.embedder, {
          prefix: folder.label,
          onProgress: (done, total) => {
            if (Date.now() - lastEmit < 500 && done < total) return; // at most two progress events per second
            lastEmit = Date.now();
            this.progress.set(folder.label, { done, total });
            this.emit({ type: "index-progress", folder: folder.label, done, total });
          },
        });
        this.lastRun = { at: new Date().toISOString(), folder: folder.label, result };
        this.emit({ type: "index-done", folder: folder.label, result, ms: Date.now() - t });
        return result;
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        this.lastRun = { at: new Date().toISOString(), folder: folder.label, error };
        this.emit({ type: "index-error", folder: folder.label, error });
        return null;
      } finally {
        this.indexing.delete(folder.label);
        this.progress.delete(folder.label);
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p;
    return p;
  }

  async indexAll() {
    const out: Record<string, IndexResult | null> = {};
    for (const f of this.settings.folders) out[f.label] = await this.indexFolder(f);
    return out;
  }

  /**
   * Fallback for file systems without change events (network drives, sandboxes):
   * re-index every n seconds. Cheap, because unchanged files are skipped by mtime.
   */
  startPolling(seconds: number) {
    if (this.poller) clearInterval(this.poller);
    this.poller = seconds > 0 ? setInterval(() => { if (!this.indexing.size) void this.indexAll(); }, seconds * 1000) : null;
  }

  /** Starts or stops file watchers so they match the settings. */
  syncWatchers() {
    for (const f of this.settings.folders) if (!this.settings.watch) this.unwatch(f);
    if (!this.settings.watch) return;
    for (const f of this.settings.folders) {
      if (this.watchers.has(f.path)) continue;
      try {
        const w = watch(f.path, { recursive: true }, (_ev, name) => {
          if (name && !String(name).toLowerCase().endsWith(".md")) return;
          clearTimeout(this.timers.get(f.path));
          this.timers.set(f.path, setTimeout(() => void this.indexFolder(f), 400));
        });
        w.on("error", (e) => this.emit({ type: "index-error", folder: f.label, error: `watcher: ${e.message}` }));
        this.watchers.set(f.path, w);
      } catch (e) {
        this.emit({ type: "index-error", folder: f.label, error: `cannot watch: ${e instanceof Error ? e.message : e}` });
      }
    }
    for (const [path, w] of this.watchers) if (!this.settings.folders.some((f) => f.path === path)) { w.close(); this.watchers.delete(path); }
  }

  private unwatch(f: Folder) {
    this.watchers.get(f.path)?.close();
    this.watchers.delete(f.path);
    clearTimeout(this.timers.get(f.path));
  }

  close() {
    for (const f of this.settings.folders) this.unwatch(f);
    if (this.poller) clearInterval(this.poller);
    this.listeners.clear();
  }

  /** Resolves when all queued index runs are finished (for tests and the CLI). */
  idle() { return this.queue.then(() => undefined, () => undefined); }

  /** Obsidian vault root of a folder: the folder itself or a parent that has `.obsidian/`. */
  vaultRoot(folder: Folder): string | null {
    if (!this.vaults.has(folder.path)) {
      let dir = folder.path, found: string | null = null;
      for (;;) {
        if (existsSync(join(dir, ".obsidian"))) { found = dir; break; }
        const up = dirname(dir);
        if (up === dir) break;
        dir = up;
      }
      this.vaults.set(folder.path, found);
    }
    return this.vaults.get(folder.path) ?? null;
  }

  /** `obsidian://open` link for an indexed path ("<label>/<file>.md"), if its folder lies in a vault. */
  obsidianUrl(path: string): string | undefined {
    const slash = path.indexOf("/");
    const folder = this.settings.folders.find((f) => f.label === path.slice(0, slash));
    const root = folder && this.vaultRoot(folder);
    if (!folder || !root) return undefined;
    const file = relative(root, join(folder.path, path.slice(slash + 1))).split("\\").join("/");
    return `obsidian://open?vault=${encodeURIComponent(basename(root))}&file=${encodeURIComponent(file)}`;
  }

  status() {
    const counts = new Map<string, number>();
    for (const n of this.store.notes()) { const l = n.path.split("/")[0]!; counts.set(l, (counts.get(l) ?? 0) + 1); }
    return {
      embedder: this.embedder.id,
      indexing: [...this.indexing],
      progress: Object.fromEntries(this.progress),
      lastRun: this.lastRun,
      folders: this.settings.folders.map((f) => { const root = this.vaultRoot(f); return { ...f, notes: counts.get(f.label) ?? 0, watching: this.watchers.has(f.path), vault: root ? basename(root) : null }; }),
    };
  }
}

function clampInt(v: unknown, min: number, max: number, name: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new SettingsError(`${name} must be an integer between ${min} and ${max}`);
  return n;
}
