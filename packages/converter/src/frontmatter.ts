import { parse } from "yaml";
import { encode } from "@toon-format/toon";

export interface SplitNote { frontmatter: string | null; data: Record<string, unknown> | null; body: string }

export function splitFrontmatter(md: string): SplitNote {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { frontmatter: null, data: null, body: md };
  let data: Record<string, unknown> | null = null;
  try {
    const parsed = parse(m[1]!);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch { /* keep raw */ }
  return { frontmatter: m[0], data, body: md.slice(m[0].length) };
}

/** Frontmatter as TOON block; falls back to the raw YAML if it cannot be parsed. */
export function frontmatterToToon(note: SplitNote): string {
  if (!note.frontmatter) return "";
  if (!note.data) return note.frontmatter;
  const normalized = JSON.parse(JSON.stringify(note.data, (_k, v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)));
  return encode(normalized) + "\n";
}
