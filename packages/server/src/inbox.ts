import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { Document } from "yaml";
import type { Folder } from "./library";
import type { Providers } from "./providers";
import { parseJsonObject, languageName, isLang } from "./locales";

/** Plain text from an HTML page: drops scripts, styles, navigation; keeps headings and paragraphs as lines. */
export function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const main = html.match(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/i)?.[2] ?? html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  const text = main
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h([1-6])[^>]*>/gi, (_m, n: string) => "\n\n" + "#".repeat(Number(n)) + " ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  return { title: decode(title), text };
}
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const MAX_INPUT = 60_000;

/** Text from pasted text, an uploaded file (md, txt, pdf) or a link. */
export async function extract(input: { text?: string; url?: string; file?: { name: string; base64: string } }, fetcher: typeof fetch = fetch): Promise<{ text: string; title: string; source: string }> {
  if (input.text?.trim()) return { text: input.text.trim().slice(0, MAX_INPUT), title: "", source: "text" };
  if (input.file) {
    const buf = Buffer.from(input.file.base64, "base64");
    if (/\.pdf$/i.test(input.file.name)) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      const { text } = await extractText(pdf, { mergePages: true });
      return { text: String(text).trim().slice(0, MAX_INPUT), title: input.file.name.replace(/\.pdf$/i, ""), source: input.file.name };
    }
    if (/\.(md|markdown|txt)$/i.test(input.file.name)) return { text: buf.toString("utf8").trim().slice(0, MAX_INPUT), title: input.file.name.replace(/\.\w+$/, ""), source: input.file.name };
    throw new InboxError("unsupported file type (use .md, .txt or .pdf)");
  }
  if (input.url) {
    let u: URL;
    try { u = new URL(input.url); } catch { throw new InboxError("invalid link"); }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new InboxError("only http(s) links");
    const r = await fetcher(u, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "brainmeter/0.1 (+notes inbox)" } });
    if (!r.ok) throw new InboxError(`link returned HTTP ${r.status}`);
    const type = r.headers.get("content-type") ?? "";
    if (type.includes("pdf")) return extract({ file: { name: "page.pdf", base64: Buffer.from(await r.arrayBuffer()).toString("base64") } });
    const body = await r.text();
    if (type.includes("html") || /<html/i.test(body)) { const h = htmlToText(body); return { text: h.text.slice(0, MAX_INPUT), title: h.title, source: u.href }; }
    return { text: body.trim().slice(0, MAX_INPUT), title: "", source: u.href };
  }
  throw new InboxError("nothing to import: paste text, choose a file or enter a link");
}

export class InboxError extends Error {}

/** Existing sub folders (relative, max depth 3) of every library folder, for the model to choose from. */
export function folderTree(folders: Folder[]): string[] {
  const out: string[] = [];
  const walk = (label: string, root: string, dir: string, depth: number) => {
    out.push(join(label, relative(root, dir)).split(sep).join("/").replace(/\/$/, ""));
    if (depth >= 3) return;
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const n of names.sort()) {
      if (n.startsWith(".") || n.startsWith("_") || n === "node_modules") continue;
      try { if (statSync(join(dir, n)).isDirectory()) walk(label, root, join(dir, n), depth + 1); } catch { /* skip */ }
    }
  };
  for (const f of folders) walk(f.label, f.path, f.path, 0);
  return out;
}

export interface Proposal { folder: string; title: string; tags: string[]; summary: string; filename: string }

export function slugify(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "note";
}

/** Asks the model for folder, title, tags and a short summary. Nothing is written here. */
export async function propose(text: string, hintTitle: string, folders: Folder[], providers: Providers, modelId: string, lang?: string, opts: { alwaysUi?: boolean } = {}): Promise<Proposal> {
  const tree = folderTree(folders);
  if (!tree.length) throw new InboxError("no note folders configured");
  const ui = lang && isLang(lang) ? languageName(lang) : null;
  // same rule as for answers: the language of the text, the UI language as fallback (or always, if set)
  const language = ui && opts.alwaysUi ? ui
    : `the language of the text${ui ? ` (if the text has no clear language, for example only a link, code or a few words: ${ui})` : ""}`;
  const system = `You file new information into a personal Markdown notes collection.
Existing folders (choose exactly one of them):
${tree.map((t) => `- ${t}`).join("\n")}

Return only a JSON object: {"folder": "<one of the folders above>", "title": "<short title>", "tags": ["<2 to 5 lowercase tags>"], "summary": "<one or two sentences>"}.
Write title and summary in ${language}.`;
  const run = providers.stream(modelId, system, [{ role: "user", content: (hintTitle ? `Title hint: ${hintTitle}\n\n` : "") + text.slice(0, 12_000) }]);
  let answer = "";
  for await (const d of run.textStream) answer += d;
  const j = parseJsonObject(answer) ?? {};
  const folder = typeof j.folder === "string" && tree.includes(j.folder.replace(/\/$/, "")) ? j.folder.replace(/\/$/, "") : tree[0]!;
  const title = (typeof j.title === "string" && j.title.trim()) || hintTitle || text.split("\n")[0]!.slice(0, 60) || "New note";
  const tags = Array.isArray(j.tags) ? j.tags.filter((t): t is string => typeof t === "string").map((t) => t.toLowerCase().trim()).filter(Boolean).slice(0, 5) : [];
  const summary = typeof j.summary === "string" ? j.summary.trim() : "";
  return { folder, title, tags, summary, filename: `${slugify(title)}.md` };
}

export function renderNote(p: { title: string; tags: string[]; summary: string; body: string; source?: string; date?: string }): string {
  const fm: Record<string, unknown> = { title: p.title };
  if (p.tags.length) fm.tags = p.tags;
  if (p.summary) fm.summary = p.summary;
  if (p.source && p.source !== "text") fm.source = p.source;
  fm.created = p.date ?? new Date().toISOString().slice(0, 10);
  const body = p.body.trim();
  const doc = new Document(fm);
  const tags = doc.get("tags", true) as { flow?: boolean } | undefined;
  if (tags) tags.flow = true; // tags: [a, b] on one line
  return `---\n${doc.toString({ lineWidth: 0, flowCollectionPadding: false }).trim()}\n---\n\n${/^#\s/.test(body) ? "" : `# ${p.title}\n\n`}${body}\n`;
}

/**
 * Writes a new note. Never overwrites: an existing file is an error, and the path
 * must stay inside the chosen library folder.
 */
export function saveNote(folders: Folder[], target: { folder: string; filename: string }, content: string): { path: string; relative: string } {
  const [label, ...sub] = target.folder.split("/");
  const lib = folders.find((f) => f.label === label);
  if (!lib) throw new InboxError(`unknown folder: ${label}`);
  if (!/^[^/\\]+\.md$/i.test(target.filename) || target.filename.startsWith(".")) throw new InboxError("file name must end in .md and contain no slashes");
  const dir = resolve(lib.path, ...sub);
  const path = resolve(dir, target.filename);
  if (!path.startsWith(resolve(lib.path) + sep)) throw new InboxError("path leaves the notes folder");
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, content, { flag: "wx" }); // wx: fail if the file exists
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new InboxError(`a note with this name already exists: ${target.folder}/${target.filename}`);
    throw e;
  }
  return { path, relative: `${target.folder}/${target.filename}` };
}
