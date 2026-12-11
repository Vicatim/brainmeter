// Builds the documentation site into site/dist: a landing page plus one page per
// Markdown file in site/pages. No dependencies: Markdown is rendered by Bun.
// Fails on broken internal links or missing images, so the CI catches them.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = import.meta.dir;
const root = join(here, "..");
const out = join(here, "dist");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version as string;
const REPO = "https://github.com/Vicatim/brainmeter";

/** Sidebar order; every page in site/pages must be listed. */
const NAV: [file: string, label: string][] = [
  ["getting-started", "Getting started"],
  ["models", "Models"],
  ["desktop", "Desktop app"],
  ["obsidian", "Obsidian"],
  ["mcp", "MCP server"],
  ["how-it-works", "How it works"],
];

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

function layout(opts: { title: string; current: string; body: string; toc?: string; landing?: boolean }) {
  const nav = NAV.map(([f, label]) => `<a href="${f}.html"${f === opts.current ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(opts.title)}</title>
<meta name="description" content="Ask your Markdown notes with a local or online model and see what every answer costs in tokens.">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css">
</head>
<body${opts.landing ? ' class="landing"' : ""}>
<header class="top">
  <a class="brand" href="index.html"><img src="assets/icon.svg" alt="" width="28" height="28">brainmeter</a>
  <nav class="top-nav"><a href="getting-started.html">Docs</a><a href="${REPO}/releases/latest">Download</a><a href="${REPO}">GitHub</a></nav>
</header>
${opts.landing ? opts.body : `<div class="docs">
  <nav class="side" aria-label="Documentation">${nav}</nav>
  <main class="content">${opts.body}</main>
  ${opts.toc ?? ""}
</div>`}
<footer class="foot">brainmeter ${version} · MIT License · <a href="${REPO}">source on GitHub</a></footer>
</body>
</html>
`;
}

const problems: string[] = [];
const pages = new Set(readdirSync(join(here, "pages")).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, "")));
for (const p of pages) if (!NAV.some(([f]) => f === p)) problems.push(`pages/${p}.md is not in NAV`);
for (const [f] of NAV) if (!pages.has(f)) problems.push(`NAV lists ${f}, but pages/${f}.md is missing`);

function render(file: string): { html: string; title: string; toc: string } {
  const md = readFileSync(join(here, "pages", `${file}.md`), "utf8");
  let html = Bun.markdown.html(md);
  const title = md.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file;
  const toc: string[] = [];
  // ids for h2/h3 and a table of contents of the h2s
  html = html.replace(/<h([23])>(.*?)<\/h\1>/g, (_m, level: string, inner: string) => {
    const id = slug(inner);
    if (level === "2") toc.push(`<a href="#${id}">${inner.replace(/<[^>]+>/g, "")}</a>`);
    return `<h${level} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${inner}</h${level}>`;
  });
  // links between pages: foo.md(#x) → foo.html(#x); external links open in a new tab
  html = html.replace(/href="([^"]+)"/g, (_m, href: string) => {
    if (/^https?:\/\//.test(href)) return `href="${href}" target="_blank" rel="noopener"`;
    const m = href.match(/^([\w-]+)\.md(#.*)?$/);
    if (m) {
      if (!pages.has(m[1]!)) problems.push(`${file}.md links to missing page ${href}`);
      return `href="${m[1]}.html${m[2] ?? ""}"`;
    }
    if (href.startsWith("#") && !html.includes(`id="${href.slice(1)}"`) && !toc.some((t) => t.includes(`"${href}"`))) problems.push(`${file}.md: anchor ${href} not found`);
    return `href="${href}"`;
  });
  for (const m of html.matchAll(/src="([^"]+)"/g)) if (!/^https?:/.test(m[1]!) && !existsSync(join(out, m[1]!))) problems.push(`${file}.md: missing image ${m[1]}`);
  const tocHtml = toc.length > 1 ? `<nav class="toc" aria-label="On this page"><span>On this page</span>${toc.join("")}</nav>` : "";
  return { html, title, toc: tocHtml };
}

mkdirSync(join(out, "assets"), { recursive: true });
const assets: [string, string][] = [
  ["packages/desktop/icon.svg", "icon.svg"],
  ["docs/demo.gif", "demo.gif"],
  ["docs/screenshots/chat.png", "chat.png"],
  ["docs/screenshots/compare.png", "compare.png"],
  ["docs/screenshots/inbox.png", "inbox.png"],
  ["docs/screenshots/chat-de.png", "chat-de.png"],
  ["docs/screenshots/chat-obsidian.png", "chat-obsidian.png"],
];
for (const [from, to] of assets) copyFileSync(join(root, from), join(out, "assets", to));
copyFileSync(join(here, "style.css"), join(out, "style.css"));

for (const [file] of NAV) {
  if (!pages.has(file)) continue;
  const { html, title, toc } = render(file);
  writeFileSync(join(out, `${file}.html`), layout({ title: `${title} · brainmeter`, current: file, body: html, toc }));
}

const landing = readFileSync(join(here, "landing.html"), "utf8").replaceAll("{{version}}", version).replaceAll("{{repo}}", REPO);
for (const m of landing.matchAll(/href="([\w-]+)\.html"/g)) if (!pages.has(m[1]!)) problems.push(`landing links to missing page ${m[1]}.html`);
for (const m of landing.matchAll(/src="([^"]+)"/g)) if (!existsSync(join(out, m[1]!))) problems.push(`landing: missing image ${m[1]}`);
writeFileSync(join(out, "index.html"), layout({ title: "brainmeter: ask your notes, see every token", current: "", body: landing, landing: true }));
writeFileSync(join(out, ".nojekyll"), "");

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`site built: ${out} (${NAV.length + 1} pages)`);
