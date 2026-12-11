import { splitFrontmatter, frontmatterToToon } from "./frontmatter";
import { segment } from "./segments";
import { tableToToon } from "./tables";
import { slimInline, slimText } from "./slim";
import { summarize } from "./summary";

export interface ConvertOptions {
  /** Frontmatter as TOON instead of YAML. */
  frontmatter?: boolean;
  /** Pipe tables as TOON tabular arrays. */
  tables?: boolean;
  /** Slim markdown: no emphasis, link targets, rules, blank lines. */
  slim?: boolean;
}

export const ALL: Required<ConvertOptions> = { frontmatter: true, tables: true, slim: true };

/** Converts one markdown note into the compact format. Code blocks stay untouched. */
export function convertNote(md: string, opts: ConvertOptions = ALL): string {
  const note = splitFrontmatter(md.replace(/\r\n/g, "\n"));
  const head = note.frontmatter ? (opts.frontmatter ? frontmatterToToon(note) : note.frontmatter) : "";
  const cell = opts.slim ? slimInline : (s: string) => s;
  const parts: string[] = [];
  for (const seg of segment(note.body)) {
    if (seg.kind === "code") parts.push(seg.lines.join("\n"));
    else if (seg.kind === "table") parts.push(opts.tables ? tableToToon(seg.lines, cell) : seg.lines.join("\n"));
    else {
      const lines = opts.slim ? slimText(seg.lines) : seg.lines;
      if (lines.length) parts.push(lines.join("\n"));
    }
  }
  let body = parts.join("\n");
  if (opts.slim) body = body.trim();
  if (head && opts.frontmatter) return `${head}---\n${body}\n`;
  return head + body + (opts.slim ? "\n" : "");
}

export interface CompactNote { path: string; title: string; compact: string; summary: string }

export function compactNote(path: string, md: string): CompactNote {
  const s = summarize(path, md);
  return { path, title: s.title, compact: convertNote(md, ALL), summary: s.text };
}
