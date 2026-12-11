// Prints the CHANGELOG section of one version (for GitHub release notes).
// Usage: bun scripts/release-notes.ts 0.2.0 [--out file]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const version = (process.argv[2] ?? "").replace(/^v/, "");
if (!version) { console.error("usage: bun scripts/release-notes.ts <version> [--out file]"); process.exit(1); }
const log = readFileSync(join(import.meta.dir, "../CHANGELOG.md"), "utf8");
const start = log.search(new RegExp(`^## \\[${version.replace(/\./g, "\\.")}\\]`, "m"));
if (start < 0) { console.error(`no section for ${version} in CHANGELOG.md`); process.exit(1); }
const rest = log.slice(start);
const next = rest.slice(1).search(/^## \[/m);
const section = (next < 0 ? rest : rest.slice(0, next + 1)).split("\n").slice(1).join("\n").trim();
const notes = `${section}\n\nFull changelog: [CHANGELOG.md](https://github.com/Vicatim/brainmeter/blob/v${version}/CHANGELOG.md)\n`;
const out = process.argv.indexOf("--out");
if (out > 0) writeFileSync(process.argv[out + 1]!, notes); else process.stdout.write(notes);
