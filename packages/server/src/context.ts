import { countTokens } from "@brainmeter/converter";
import type { SearchResult } from "./search";
import type { Store } from "./store";

export type Mode = "raw" | "compact";

export interface Source {
  id: string; noteId: number; path: string; title: string; heading: string; score: number;
  /** obsidian://open link when the note lives in an Obsidian vault. */
  obsidian?: string;
}
export interface BuiltContext { mode: Mode; text: string; tokens: number; sources: Source[] }

export const SYSTEM_PROMPT = `You answer questions using the user's notes below.
Answer in the language of the latest question. Be concise.
Cite sources as [1], [2] using the numbers of the excerpts. If the notes do not contain the answer, say so.
The excerpts were retrieved for the latest question only. Earlier answers in the conversation were based on other excerpts; do not judge or correct them against these notes.`;

/**
 * raw:     the retrieved chunks as stored markdown.
 * compact: the same chunks in the compact format. The summaries are used to
 *          select notes (retrieval), they are not sent to the model.
 */
export function buildContext(result: SearchResult, mode: Mode): BuiltContext {
  const sources: Source[] = result.hits.map((h, i) => ({
    id: String(i + 1), noteId: h.note.id, path: h.note.path, title: h.note.title, heading: h.chunk.heading, score: Number(h.score.toFixed(3)),
  }));
  const parts: string[] = [];
  if (mode === "compact") {
    result.hits.forEach((h, i) => parts.push(`[${i + 1}] ${h.note.path}${h.chunk.heading ? " › " + h.chunk.heading : ""}\n${h.chunk.compact}`));
  } else {
    result.hits.forEach((h, i) => parts.push(`### [${i + 1}] ${h.note.title}${h.chunk.heading ? " — " + h.chunk.heading : ""} (${h.note.path})\n\n${h.chunk.raw}`));
  }
  const text = parts.join(mode === "compact" ? "\n" : "\n\n");
  return { mode, text, tokens: countTokens(text), sources };
}

/** What sending every note in full (raw) would cost: the naive "paste the whole vault" baseline. */
export function fullVaultTokens(store: Store): number {
  return store.stats().raw_tokens;
}

export function promptTokens(question: string, ctx: BuiltContext): number {
  return countTokens(SYSTEM_PROMPT) + ctx.tokens + countTokens(question);
}
