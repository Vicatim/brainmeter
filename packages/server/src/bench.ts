#!/usr/bin/env bun
/**
 * Per-question token benchmark.
 *   bun src/bench.ts --notes <dir> --questions <file.json> [--files <list>] [--db <path>]
 *                    [--embedder hash|ollama] [--model <id>] [--out <report.md>] [--labels-only]
 * questions file: [{ "q": "...", "expect": "path/of/note.md", "keywords": ["must", "appear"], "unanswerable": true, "label": "..." }]
 *   expect:       note that should be retrieved (paths may carry a folder prefix, the end is compared)
 *   keywords:     all must appear in the answer (case-insensitive) for it to count as correct
 *   unanswerable: the notes do not contain the answer; correct = the model says so
 * Without --model only the prompt sizes are measured; with --model each question
 * is answered in both modes and the model-reported usage is recorded.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Store } from "./store";
import { hashEmbedder, ollamaEmbedder } from "./embed";
import { search } from "./search";
import { buildContext, promptTokens, SYSTEM_PROMPT, type Mode } from "./context";
import { createProviders, type Usage } from "./providers";
import { loadConfig } from "./config";

const argv = process.argv.slice(2);
const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const notes = arg("--notes"), qfile = arg("--questions");
if (!notes || !qfile) { console.error("usage: bench.ts --notes <dir> --questions <file.json> [...]"); process.exit(1); }

const cfg = loadConfig();
const embedder = arg("--embedder") === "hash" ? hashEmbedder() : ollamaEmbedder(cfg.embedModel, cfg.ollamaUrl + "/api");
const store = new Store(arg("--db") ?? ":memory:");
const files = arg("--files") ? readFileSync(arg("--files")!, "utf8").split("\n").map((s) => s.trim()).filter((s) => s.endsWith(".md")) : undefined;
const t0 = Date.now();
await store.index(notes, embedder, { files, onProgress: (d, t) => { if (d % 50 === 0) console.error(`indexed ${d}/${t}`); } });
console.error(`index ready in ${((Date.now() - t0) / 1000).toFixed(1)} s (${embedder.id})`);

const questions = JSON.parse(readFileSync(qfile, "utf8")) as { q: string; expect?: string; label?: string; keywords?: string[]; unanswerable?: boolean }[];
const NOT_FOUND = /\b(not|no|don't|doesn't|does not|cannot|can't|nothing)\b.*\b(notes?|information|mention|contain|say)/i;
function isCorrect(item: (typeof questions)[number], answer: string | undefined): boolean | null {
  if (answer == null) return null;
  if (item.unanswerable) return NOT_FOUND.test(answer);
  if (!item.keywords?.length) return null;
  const a = answer.toLowerCase();
  return item.keywords.every((k) => a.includes(k.toLowerCase()));
}
const matches = (path: string, expect: string) => path === expect || path.endsWith("/" + expect);
const model = arg("--model");
const providers = model ? createProviders(cfg) : null;
const stats = store.stats();

interface Row { label: string; q: string; hit: boolean | null; rank: number | null; correct?: Partial<Record<Mode, boolean | null>>; full: number; raw: number; compact: number; real?: Partial<Record<Mode, Usage | null>>; answers?: Partial<Record<Mode, string>> }
const rows: Row[] = [];
for (const [i, item] of questions.entries()) {
  const r = await search(store, embedder, item.q);
  const raw = buildContext(r, "raw"), compact = buildContext(r, "compact");
  const row: Row = {
    label: item.label ?? `F${i + 1}`, q: item.q,
    hit: item.expect ? r.hits.some((h) => matches(h.note.path, item.expect!)) : null,
    rank: item.expect ? (r.hits.findIndex((h) => matches(h.note.path, item.expect!)) + 1 || null) : null,
    full: stats.raw_tokens + promptTokens(item.q, { ...raw, text: "", tokens: 0 }),
    raw: promptTokens(item.q, raw), compact: promptTokens(item.q, compact),
  };
  if (providers && model) {
    row.real = {}; row.answers = {};
    for (const ctx of [raw, compact]) {
      const run = providers.stream(model, `${SYSTEM_PROMPT}\n\n# Notes\n\n${ctx.text}`, [{ role: "user", content: item.q }]);
      let text = "";
      for await (const d of run.textStream) text += d;
      row.real[ctx.mode] = await run.usage;
      row.answers[ctx.mode] = text.trim();
    }
    row.correct = { raw: isCorrect(item, row.answers.raw), compact: isCorrect(item, row.answers.compact) };
  }
  rows.push(row);
  console.error(`${row.label}: raw ${row.raw} · compact ${row.compact}${row.hit === null ? "" : row.hit ? " · hit" : " · MISS"}`);
}

const n = (x: number) => x.toLocaleString("de-DE");
const pct = (a: number, b: number) => `${((1 - a / b) * 100).toFixed(1)} %`;
const sum = (f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);
const labelsOnly = argv.includes("--labels-only");
const yn = (x: boolean | null | undefined) => (x == null ? "–" : x ? "ja" : "nein");
const L: string[] = [];
L.push(`Notizen: ${n(stats.notes)} · Abschnitte: ${n(stats.chunks)} · Einbettung: ${embedder.id} · Top-k: 6 Abschnitte`, "");
L.push("| Frage | Volltext roh | RAG roh | Kurzfassung + RAG kompakt | Ersparnis ggü. RAG roh | ggü. Volltext | Treffer |", "|---|---:|---:|---:|---:|---:|:-:|");
for (const r of rows) L.push(`| ${labelsOnly ? r.label : `${r.label}: ${r.q}`} | ${n(r.full)} | ${n(r.raw)} | ${n(r.compact)} | ${pct(r.compact, r.raw)} | ${pct(r.compact, r.full)} | ${r.hit === null ? "–" : r.hit ? "ja" : "nein"} |`);
L.push(`| **Summe** | ${n(sum((r) => r.full))} | ${n(sum((r) => r.raw))} | ${n(sum((r) => r.compact))} | ${pct(sum((r) => r.compact), sum((r) => r.raw))} | ${pct(sum((r) => r.compact), sum((r) => r.full))} | ${rows.filter((r) => r.hit).length}/${rows.filter((r) => r.hit !== null).length} |`);
const ranked = rows.filter((r) => r.hit !== null);
if (ranked.length) {
  const hit1 = ranked.filter((r) => r.rank === 1).length;
  const mrr = ranked.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / ranked.length;
  L.push("", `Suche: Hit@1 ${hit1}/${ranked.length} · Hit@6 ${ranked.filter((r) => r.hit).length}/${ranked.length} · MRR ${mrr.toFixed(2)} (erwartete Notiz unter den Abschnitten; gleich in beiden Modi)`);
}
if (model) {
  const acc = (m: Mode) => { const c = rows.map((r) => r.correct?.[m]).filter((x) => x != null); return `${c.filter(Boolean).length}/${c.length}`; };
  L.push("", `Antwortgenauigkeit (${model}): roh ${acc("raw")} · kompakt ${acc("compact")} (Stichwörter in der Antwort bzw. „steht nicht in den Notizen“ bei unbeantwortbaren Fragen)`);
  L.push("", `Echte Werte aus der Modellantwort (${model}), Eingabe-Tokens:`, "");
  L.push("| Frage | RAG roh | RAG kompakt | Ersparnis | Ausgabe roh | Ausgabe kompakt | richtig roh | richtig kompakt |", "|---|---:|---:|---:|---:|---:|:-:|:-:|");
  for (const r of rows) {
    const a = r.real?.raw, b = r.real?.compact;
    L.push(`| ${r.label} | ${a ? n(a.inputTokens) : "–"} | ${b ? n(b.inputTokens) : "–"} | ${a && b ? pct(b.inputTokens, a.inputTokens) : "–"} | ${a ? n(a.outputTokens) : "–"} | ${b ? n(b.outputTokens) : "–"} | ${yn(r.correct?.raw)} | ${yn(r.correct?.compact)} |`);
  }
  if (!labelsOnly) {
    L.push("", "### Antworten", "");
    for (const r of rows) L.push(`**${r.label}: ${r.q}**`, "", `- roh: ${r.answers?.raw?.replace(/\n+/g, " ")}`, `- kompakt: ${r.answers?.compact?.replace(/\n+/g, " ")}`, "");
  }
}
const report = L.join("\n") + "\n";
const out = arg("--out");
if (out) writeFileSync(out, report); else console.log(report);
