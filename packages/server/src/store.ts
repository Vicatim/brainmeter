import { Database } from "bun:sqlite";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { listMarkdown } from "@brainmeter/converter";
import { prepareNote } from "./chunk";
import type { Embedder } from "./embed";

export interface NoteRow {
  id: number; path: string; title: string; summary: string;
  raw_tokens: number; compact_tokens: number; summary_tokens: number;
}
export interface ChunkRow {
  id: number; note_id: number; heading: string; raw: string; compact: string;
  raw_tokens: number; compact_tokens: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, title TEXT NOT NULL, mtime REAL NOT NULL,
  raw TEXT NOT NULL, compact TEXT NOT NULL, summary TEXT NOT NULL,
  raw_tokens INTEGER NOT NULL, compact_tokens INTEGER NOT NULL, summary_tokens INTEGER NOT NULL,
  summary_emb BLOB
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL, heading TEXT NOT NULL, raw TEXT NOT NULL, compact TEXT NOT NULL,
  raw_tokens INTEGER NOT NULL, compact_tokens INTEGER NOT NULL, emb BLOB
);
CREATE INDEX IF NOT EXISTS chunks_note ON chunks(note_id);
`;

export interface IndexOptions { files?: string[]; prefix?: string; onProgress?: (done: number, total: number) => void }
export interface IndexResult { files: number; added: number; removed: number; errors: { path: string; error: string }[] }

const likePrefix = (p: string) => p.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
const toBlob = (v: Float32Array) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
const fromBlob = (b: Uint8Array) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

export class Store {
  db: Database;
  private vectors: { notes: Map<number, Float32Array>; chunks: { id: number; noteId: number; v: Float32Array }[] } | null = null;

  constructor(path = ":memory:") {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;"); // web and MCP server may share the file
    this.db.exec(SCHEMA);
  }

  get embedderId(): string | null {
    return (this.db.query("SELECT value FROM meta WHERE key = 'embedder'").get() as { value: string } | null)?.value ?? null;
  }

  /**
   * Indexes all markdown files below root. Unchanged files (same mtime) are
   * skipped; a different embedder forces a full rebuild. With `prefix`, paths
   * are stored as "<prefix>/<relative path>" so several folders can share one
   * index, and only that prefix is cleaned up. Unreadable files are reported,
   * not fatal.
   */
  async index(root: string, embedder: Embedder, opts: IndexOptions = {}): Promise<IndexResult> {
    if (this.embedderId && this.embedderId !== embedder.id) this.db.exec("DELETE FROM notes;");
    this.db.query("INSERT OR REPLACE INTO meta (key, value) VALUES ('embedder', ?)").run(embedder.id);
    const prefix = opts.prefix ? opts.prefix.replace(/\/+$/, "") + "/" : "";
    const files = opts.files ?? listMarkdown(root);
    const known = new Map((this.db.query("SELECT path, mtime FROM notes WHERE path LIKE ? ESCAPE '\\'").all(likePrefix(prefix)) as { path: string; mtime: number }[]).map((r) => [r.path, r.mtime]));
    const seen = new Set<string>();
    const errors: { path: string; error: string }[] = [];
    let added = 0;
    for (let i = 0; i < files.length; i++) {
      const rel = files[i]!;
      const key = prefix + rel;
      seen.add(key);
      try {
        const mtime = statSync(join(root, rel)).mtimeMs;
        if (known.get(key) === mtime) { opts.onProgress?.(i + 1, files.length); continue; }
        const note = prepareNote(key, readFileSync(join(root, rel), "utf8"));
        const [summaryEmb] = await embedder.embed([note.summary]);
        const chunkEmbs = note.chunks.length ? await embedder.embed(note.chunks.map((c) => `${note.title}\n${c.heading}\n${c.compact}`)) : [];
        this.db.transaction(() => {
          this.db.query("DELETE FROM notes WHERE path = ?").run(key);
          const r = this.db.query(`INSERT INTO notes (path, title, mtime, raw, compact, summary, raw_tokens, compact_tokens, summary_tokens, summary_emb)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`).get(
            key, note.title, mtime, note.raw, note.compact, note.summary, note.rawTokens, note.compactTokens, note.summaryTokens, toBlob(summaryEmb!),
          ) as { id: number };
          const ins = this.db.query(`INSERT INTO chunks (note_id, ord, heading, raw, compact, raw_tokens, compact_tokens, emb) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
          note.chunks.forEach((c, ord) => ins.run(r.id, ord, c.heading, c.raw, c.compact, c.rawTokens, c.compactTokens, toBlob(chunkEmbs[ord]!)));
        })();
        added++;
      } catch (e) {
        errors.push({ path: key, error: e instanceof Error ? e.message : String(e) });
        if (errors.length === 1 && /ECONNREFUSED|fetch failed|Unable to connect/i.test(String(e))) throw new Error(`embedding model not reachable: ${String(e)}`);
      }
      opts.onProgress?.(i + 1, files.length);
    }
    let removed = 0;
    for (const p of known.keys()) if (!seen.has(p)) { this.db.query("DELETE FROM notes WHERE path = ?").run(p); removed++; }
    this.vectors = null;
    return { files: files.length, added, removed, errors };
  }

  /** Removes every note stored under a prefix (a folder that was taken out of the library). */
  removePrefix(prefix: string): number {
    const r = this.db.query("DELETE FROM notes WHERE path LIKE ? ESCAPE '\\'").run(likePrefix(prefix.replace(/\/+$/, "") + "/"));
    this.vectors = null;
    return r.changes;
  }

  /** Vectors are kept in memory after the first search (search runs in code, no sqlite extension). */
  loadVectors() {
    if (this.vectors) return this.vectors;
    const notes = new Map<number, Float32Array>();
    for (const r of this.db.query("SELECT id, summary_emb FROM notes WHERE summary_emb IS NOT NULL").all() as { id: number; summary_emb: Uint8Array }[]) notes.set(r.id, fromBlob(r.summary_emb));
    const chunks = (this.db.query("SELECT id, note_id, emb FROM chunks WHERE emb IS NOT NULL").all() as { id: number; note_id: number; emb: Uint8Array }[])
      .map((r) => ({ id: r.id, noteId: r.note_id, v: fromBlob(r.emb) }));
    this.vectors = { notes, chunks };
    return this.vectors;
  }

  notes(): NoteRow[] {
    return this.db.query("SELECT id, path, title, summary, raw_tokens, compact_tokens, summary_tokens FROM notes ORDER BY path").all() as NoteRow[];
  }
  note(id: number) {
    return this.db.query("SELECT id, path, title, raw, compact, summary, raw_tokens, compact_tokens, summary_tokens FROM notes WHERE id = ?").get(id) as
      (NoteRow & { raw: string; compact: string }) | null;
  }
  chunks(ids: number[]): ChunkRow[] {
    if (!ids.length) return [];
    const rows = this.db.query(`SELECT id, note_id, heading, raw, compact, raw_tokens, compact_tokens FROM chunks WHERE id IN (${ids.map(() => "?").join(",")})`).all(...ids) as ChunkRow[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((i) => byId.get(i)!).filter(Boolean);
  }
  stats() {
    return this.db.query(`SELECT COUNT(*) AS notes, COALESCE(SUM(raw_tokens),0) AS raw_tokens, COALESCE(SUM(compact_tokens),0) AS compact_tokens,
      COALESCE(SUM(summary_tokens),0) AS summary_tokens, (SELECT COUNT(*) FROM chunks) AS chunks FROM notes`).get() as
      { notes: number; raw_tokens: number; compact_tokens: number; summary_tokens: number; chunks: number };
  }
}
