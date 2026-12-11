// Prepares everything the Tauri bundle needs:
//   src-tauri/binaries/brainmeter-server-<target triple>  (bun build --compile of the server)
//   src-tauri/resources/{web,locales,examples/notes}      (read via BRAIN_RESOURCES)
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const root = join(import.meta.dir, "../../..");
const tauri = join(import.meta.dir, "../src-tauri");

// TARGET_TRIPLE builds the sidecar for another target (CI builds Intel Macs on Apple silicon).
const triple = process.env.TARGET_TRIPLE
  || (await $`rustc --print host-tuple`.nothrow().quiet()).stdout.toString().trim()
  || (await $`rustc -vV`.quiet()).stdout.toString().match(/host: (.+)/)![1]!;
const bunTarget: Record<string, string> = {
  "aarch64-apple-darwin": "bun-darwin-arm64",
  "x86_64-apple-darwin": "bun-darwin-x64",
  "x86_64-unknown-linux-gnu": "bun-linux-x64",
  "aarch64-unknown-linux-gnu": "bun-linux-arm64",
  "x86_64-pc-windows-msvc": "bun-windows-x64",
};
const target = process.env.BUN_TARGET ?? bunTarget[triple];
if (!target) throw new Error(`no bun target for ${triple}; set BUN_TARGET`);

console.log("building web UI …");
await $`bunx --bun vite build`.cwd(join(root, "packages/web"));

console.log(`compiling server for ${triple} …`);
mkdirSync(join(tauri, "binaries"), { recursive: true });
const ext = triple.includes("windows") ? ".exe" : "";
await $`bun build --compile --target=${target} --no-compile-autoload-dotenv --no-compile-autoload-bunfig ${join(root, "packages/server/src/main.ts")} --outfile ${join(tauri, "binaries", `brainmeter-server-${triple}${ext}`)}`;

console.log("copying resources …");
const res = join(tauri, "resources");
for (const [from, to] of [["packages/web/dist", "web"], ["locales", "locales"], ["examples/notes", "examples/notes"]] as const) {
  const src = join(root, from);
  if (!existsSync(src)) throw new Error(`missing ${src}`);
  cpSync(src, join(res, to), { recursive: true, force: true });
}
console.log("ready: cd packages/desktop/src-tauri && cargo tauri build --bundles app");
