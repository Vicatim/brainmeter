// Sets one version everywhere: package.json files, the Tauri app, the Obsidian plugin,
// the MCP server name, the README badges. Usage: bun scripts/version.ts 0.2.0
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
  console.error("usage: bun scripts/version.ts <major.minor.patch>");
  process.exit(1);
}
const root = join(import.meta.dir, "..");
const changed: string[] = [];

function edit(rel: string, fn: (s: string) => string) {
  const p = join(root, rel);
  if (!existsSync(p)) return;
  const before = readFileSync(p, "utf8");
  const after = fn(before);
  if (after !== before) { writeFileSync(p, after); changed.push(rel); }
}
const jsonVersion = (s: string) => s.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`);

edit("package.json", jsonVersion);
for (const dir of readdirSync(join(root, "packages"))) edit(`packages/${dir}/package.json`, jsonVersion);
edit("packages/desktop/src-tauri/tauri.conf.json", jsonVersion);
edit("packages/desktop/src-tauri/Cargo.toml", (s) => s.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${version}$2`));
edit("packages/desktop/src-tauri/Cargo.lock", (s) => s.replace(/(name = "brainmeter-desktop"\nversion = ")[^"]+(")/, `$1${version}$2`));
edit("packages/obsidian/manifest.json", jsonVersion);
// Obsidian looks up the minimum app version per plugin version here.
edit("packages/obsidian/versions.json", (s) => {
  const min = JSON.parse(readFileSync(join(root, "packages/obsidian/manifest.json"), "utf8")).minAppVersion;
  return JSON.stringify({ ...JSON.parse(s), [version]: min }, null, 2) + "\n";
});
edit("packages/mcp/src/server.ts", (s) => s.replace(/(version = ")[^"]+(")/, `$1${version}$2`));
edit("README.md", (s) => s
  .replace(/badge\/release-v[^-]+-blue\)\]\(([^)]*\/releases\/tag\/)v[^)]+\)/, `badge/release-v${version}-blue)]($1v${version})`)
  .replace(/badge\/changelog-[^-]+-lightgrey/, `badge/changelog-${version}-lightgrey`));

console.log(changed.length ? `version ${version}:\n  ${changed.join("\n  ")}` : `already ${version}`);
