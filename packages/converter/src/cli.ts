#!/usr/bin/env bun
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { listMarkdown } from "./files";
import { compactNote } from "./convert";
import { measureNote, totals } from "./measure";
import { reportMarkdown } from "./report";
import { countTokens } from "./tokens";

const HELP = `brain – compact markdown notes for LLMs

  brain convert <dir> [--out <dir>] [--report <file.md>] [--json] [--files <list>]
  brain count <file>

convert   measures every .md file (raw vs. compact, per format brick).
          --out     writes compact notes plus _summaries.md
          --report  writes the measurement as a markdown table
          --no-paths  report per area only, no file names
          --files   limit to paths listed (one per line, relative to <dir>)
count     prints the token estimate of one file`;

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

export function main(argv: string[]): number {
  const [cmd, target, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help" || !target) { console.log(HELP); return cmd ? 1 : 0; }
  if (cmd === "count") { console.log(countTokens(readFileSync(target, "utf8"))); return 0; }
  if (cmd !== "convert") { console.error(`unknown command: ${cmd}`); return 1; }

  const root = resolve(target);
  const out = arg(rest, "--out");
  const report = arg(rest, "--report");
  const list = arg(rest, "--files");
  const files = list
    ? readFileSync(list, "utf8").split("\n").map((s) => s.trim()).filter((s) => s && s.endsWith(".md"))
    : listMarkdown(root);
  const measures = [];
  const summaries: string[] = [];
  for (const rel of files) {
    const md = readFileSync(join(root, rel), "utf8");
    measures.push(measureNote(rel, md));
    if (out) {
      const c = compactNote(rel, md);
      const dest = join(out, rel);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, c.compact);
      summaries.push(c.summary);
    }
  }
  if (out) writeFileSync(join(out, "_summaries.md"), summaries.join("\n\n") + "\n");
  const t = totals(measures);
  if (rest.includes("--json")) console.log(JSON.stringify({ totals: t, files: measures }, null, 2));
  else {
    const saved = t.raw - t.cumulative.slim;
    console.log(`${t.files} files · raw ${t.raw} tokens · compact ${t.cumulative.slim} · saved ${saved} (${((saved / (t.raw || 1)) * 100).toFixed(1)} %) · summaries ${t.summary}`);
  }
  if (report) writeFileSync(report, reportMarkdown(t, measures, "Messung", { paths: !rest.includes("--no-paths") }));
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
