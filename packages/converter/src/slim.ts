/** Inline slimming: emphasis, links, images, wiki links, html comments. */
export function slimInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt.trim() ? `[Bild: ${alt.trim()}]` : ""))
    // Obsidian embeds: attachments vanish, embedded notes stay as a reference
    .replace(/!\[\[([^\]]+)\]\]/g, (_m, inner: string) => (ATTACHMENT.test(inner.split("|")[0]!) ? "" : wikiTarget(inner)))
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_m, inner: string) => wikiTarget(inner))
    .replace(/%%.*?%%/g, "") // Obsidian inline comment
    .replace(/==([^=\n]+)==/g, "$1") // Obsidian highlight
    .replace(/\s+\^[A-Za-z0-9-]+$/, "") // Obsidian block id at the end of a line
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, "$1")
    .replace(/<(https?:\/\/[^>]+)>/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/<br\s*\/?>/gi, " ");
}

const ATTACHMENT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp3|wav|m4a|ogg|mp4|webm|mov|canvas|excalidraw)$/i;

/** `Note#Heading` → "Note › Heading", `#Heading` → "Heading", block refs (`#^id`) are dropped. */
function wikiTarget(inner: string): string {
  const [target = ""] = inner.split("|");
  const [note = "", ...rest] = target.split("#").map((x) => x.trim());
  const heading = rest.filter((h) => h && !h.startsWith("^")).join(" › ");
  if (!note) return heading;
  return heading ? `${note} › ${heading}` : note;
}

/** Obsidian callout header `> [!note]- Title` → `> Note: Title`. */
function callout(line: string): string {
  return line.replace(/^(\s*>\s*)\[!([\w-]+)\][+-]?\s*(.*)$/, (_m, q: string, kind: string, title: string) => {
    const k = kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase();
    return title.trim() ? `${q}${k}: ${title.trim()}` : `${q}${k}`;
  });
}

/** Block slimming for text lines (code and tables are handled elsewhere). */
export function slimText(lines: string[]): string[] {
  const text = lines.join("\n").replace(/<!--[\s\S]*?-->/g, "").replace(/%%[\s\S]*?%%/g, "");
  const out: string[] = [];
  for (let raw of text.split("\n")) {
    let line = raw.replace(/\s+$/, "");
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue; // horizontal rule
    line = line.replace(/^(\s*)[*+](\s+)/, "$1-$2");
    line = line.replace(/^(#{1,6})\s+(.*?)\s*#*\s*$/, "$1 $2");
    line = slimInline(callout(line));
    if (line.trim() === "") {
      continue; // blank lines carry no meaning for the model
    }
    out.push(line);
  }
  return out;
}
