import { splitFrontmatter } from "./frontmatter";
import { segment } from "./segments";
import { slimInline } from "./slim";

export interface Summary { title: string; text: string }

const MAX_WORDS = 40;

/**
 * Extractive short version (no model needed): title, tags, outline of
 * second-level headings and the first sentences of the body.
 * A model-written summary can replace it later; this is the baseline.
 */
export function summarize(path: string, md: string): Summary {
  const note = splitFrontmatter(md.replace(/\r\n/g, "\n"));
  const fm = note.data ?? {};
  const textLines = segment(note.body).filter((s) => s.kind === "text").flatMap((s) => s.lines);
  const h1 = textLines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, "").trim();
  const file = path.split("/").pop()!.replace(/\.md$/i, "");
  const title = String((fm as any).title ?? (fm as any).titel ?? h1 ?? file).trim();
  const tagsRaw = (fm as any).tags ?? (fm as any).schlagwoerter;
  const inlineTags = [...new Set(textLines.filter((l) => !/^\s*#{1,6}\s/.test(l)).flatMap((l) => [...l.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu)].map((m) => m[1]!)))];
  const tags = Array.isArray(tagsRaw) ? tagsRaw.join(",") : typeof tagsRaw === "string" ? tagsRaw : inlineTags.slice(0, 12).join(",");
  // Obsidian aliases are other names of the note: good search terms
  const aliasRaw = (fm as any).aliases ?? (fm as any).alias;
  const aliases = Array.isArray(aliasRaw) ? aliasRaw.join(", ") : typeof aliasRaw === "string" ? aliasRaw : "";
  const h2 = textLines.filter((l) => /^##\s+/.test(l)).map((l) => slimInline(l.replace(/^##\s+/, "").trim()));
  const prose = textLines
    .filter((l) => l.trim() && !/^\s*(#|>|\||<!--)/.test(l))
    .map((l) => slimInline(l.replace(/^\s*([-*+]|\d+\.)\s+/, "").trim()))
    .join(" ");
  const words = prose.split(/\s+/).filter(Boolean);
  const lead = words.slice(0, MAX_WORDS).join(" ") + (words.length > MAX_WORDS ? " …" : "");
  const lines = [`# ${title}`, `pfad: ${path}`];
  if (aliases) lines.push(`aliases: ${aliases}`);
  if (tags) lines.push(`tags: ${tags}`);
  if (h2.length) lines.push(`teile: ${h2.slice(0, 12).join("; ")}`);
  if (lead) lines.push(lead);
  return { title, text: lines.join("\n") };
}
