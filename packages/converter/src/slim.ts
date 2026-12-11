/** Inline slimming: emphasis, links, images, wiki links, html comments. */
export function slimInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt.trim() ? `[Bild: ${alt.trim()}]` : ""))
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, "$1")
    .replace(/<(https?:\/\/[^>]+)>/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/<br\s*\/?>/gi, " ");
}

/** Block slimming for text lines (code and tables are handled elsewhere). */
export function slimText(lines: string[]): string[] {
  const text = lines.join("\n").replace(/<!--[\s\S]*?-->/g, "");
  const out: string[] = [];
  for (let raw of text.split("\n")) {
    let line = raw.replace(/\s+$/, "");
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue; // horizontal rule
    line = line.replace(/^(\s*)[*+](\s+)/, "$1-$2");
    line = line.replace(/^(#{1,6})\s+(.*?)\s*#*\s*$/, "$1 $2");
    line = slimInline(line);
    if (line.trim() === "") {
      continue; // blank lines carry no meaning for the model
    }
    out.push(line);
  }
  return out;
}
