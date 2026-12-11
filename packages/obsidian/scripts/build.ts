// Builds the plugin into dist/: main.js (CommonJS, obsidian external), manifest.json, styles.css.
// Copy those three files to <vault>/.obsidian/plugins/brainmeter/.
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const out = join(root, "dist");
mkdirSync(out, { recursive: true });
const r = await Bun.build({
  entrypoints: [join(root, "src/main.ts")],
  outdir: out,
  naming: "main.js",
  format: "cjs",
  target: "browser",
  external: ["obsidian", "electron"],
  minify: false,
});
if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
for (const f of ["manifest.json", "styles.css"]) copyFileSync(join(root, f), join(out, f));
console.log(`built ${out}/main.js`);
