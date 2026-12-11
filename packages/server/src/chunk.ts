import { convertNote, countTokens, summarize, splitFrontmatter, segment } from "@second-brain/converter";

export interface Chunk { heading: string; raw: string; compact: string; rawTokens: number; compactTokens: number }
export interface PreparedNote {
  path: string; title: string; raw: string; compact: string; summary: string;
  rawTokens: number; compactTokens: number; summaryTokens: number; chunks: Chunk[];
}

const MAX_CHUNK_TOKENS = 500;

/**
 * Splits a note at headings (level 1–3) outside code blocks. Each chunk keeps
 * its raw markdown and its compact form, so both modes retrieve the same text.
 * Oversized sections are split further at paragraph boundaries.
 */
export function chunkNote(md: string): { heading: string; raw: string }[] {
  const { frontmatter, body } = splitFrontmatter(md.replace(/\r\n/g, "\n"));
  const sections: { heading: string; lines: string[] }[] = [{ heading: "", lines: [] }];
  for (const seg of segment(body)) {
    for (const line of seg.lines) {
      const h = seg.kind === "text" ? line.match(/^(#{1,3})\s+(.*)$/) : null;
      if (h) sections.push({ heading: h[2]!.trim(), lines: [line] });
      else sections[sections.length - 1]!.lines.push(line);
    }
  }
  const out: { heading: string; raw: string }[] = [];
  let first = true;
  for (const s of sections) {
    let raw = s.lines.join("\n").trim();
    if (!raw) continue;
    if (first && frontmatter) raw = frontmatter + raw;
    first = false;
    if (countTokens(raw) <= MAX_CHUNK_TOKENS) { out.push({ heading: s.heading, raw }); continue; }
    let buf = "";
    for (const para of raw.split(/\n{2,}/)) {
      if (buf && countTokens(buf + "\n\n" + para) > MAX_CHUNK_TOKENS) { out.push({ heading: s.heading, raw: buf }); buf = para; }
      else buf = buf ? buf + "\n\n" + para : para;
    }
    if (buf) out.push({ heading: s.heading, raw: buf });
  }
  return out;
}

export function prepareNote(path: string, md: string): PreparedNote {
  const s = summarize(path, md);
  const compact = convertNote(md);
  const chunks = chunkNote(md).map((c) => {
    const cc = convertNote(c.raw).trim();
    return { heading: c.heading, raw: c.raw, compact: cc, rawTokens: countTokens(c.raw), compactTokens: countTokens(cc) };
  });
  return {
    path, title: s.title, raw: md, compact, summary: s.text,
    rawTokens: countTokens(md), compactTokens: countTokens(compact), summaryTokens: countTokens(s.text), chunks,
  };
}
