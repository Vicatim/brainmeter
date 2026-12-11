import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** All markdown files below root (skips dot folders and node_modules). */
export function listMarkdown(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    let names: string[];
    try { names = readdirSync(dir).sort(); } catch { return; } // unreadable: skip
    for (const name of names) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const p = join(dir, name);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) walk(p);
      else if (st.isFile() && name.toLowerCase().endsWith(".md")) out.push(relative(root, p));
    }
  };
  walk(root);
  return out;
}
