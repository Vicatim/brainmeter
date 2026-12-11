import { cosine, type Embedder } from "./embed";
import type { Store, ChunkRow, NoteRow } from "./store";

export interface Hit { chunk: ChunkRow; note: NoteRow; score: number }
export interface SearchResult { hits: Hit[]; notes: { note: NoteRow; score: number }[] }

/**
 * Two-stage retrieval: the short summaries pick the most relevant notes,
 * then chunks are ranked by their own similarity plus a bonus for belonging
 * to a selected note.
 */
export async function search(store: Store, embedder: Embedder, query: string, opts: { k?: number; notes?: number } = {}): Promise<SearchResult> {
  const k = opts.k ?? 6;
  const topNotes = opts.notes ?? 4;
  const [q] = await embedder.embed([query], "query");
  const { notes, chunks } = store.loadVectors();
  const noteScores = [...notes].map(([id, v]) => ({ id, score: cosine(q!, v) })).sort((a, b) => b.score - a.score);
  const selected = new Map(noteScores.slice(0, topNotes).map((n) => [n.id, n.score]));
  const scored = chunks.map((c) => ({ id: c.id, noteId: c.noteId, score: cosine(q!, c.v) + 0.3 * (selected.get(c.noteId) ?? 0) }));
  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, k);
  const rows = store.chunks(picked.map((p) => p.id));
  const allNotes = new Map(store.notes().map((n) => [n.id, n]));
  return {
    hits: rows.map((chunk, i) => ({ chunk, note: allNotes.get(chunk.note_id)!, score: picked[i]!.score })),
    notes: noteScores.slice(0, topNotes).map((n) => ({ note: allNotes.get(n.id)!, score: n.score })),
  };
}
