import { BRICKS, type Brick, type FileMeasure, type Totals } from "./measure";

const LABEL: Record<Brick, string> = {
  frontmatter: "Frontmatter → TOON",
  tables: "Tabellen → TOON",
  slim: "Schlankes Markdown",
};

const pct = (a: number, b: number) => (b ? `${((1 - a / b) * 100).toFixed(1)} %` : "–");
const n = (x: number) => x.toLocaleString("de-DE");

export function reportMarkdown(t: Totals, ms: FileMeasure[], title = "Messung", opts: { paths?: boolean } = { paths: true }): string {
  const L: string[] = [];
  L.push(`# ${title}`, "");
  L.push(`Dateien: ${n(t.files)} · mit Frontmatter: ${n(t.withFrontmatter)} · mit Tabellen: ${n(t.withTables)}`);
  L.push(`Tokenzähler: o200k_base (js-tiktoken), Schätzung.`, "");
  L.push("## Je Formatbaustein (einzeln angewendet)", "");
  L.push("| Baustein | vorher | nachher | Einsparung |", "|---|---:|---:|---:|");
  for (const b of BRICKS) L.push(`| ${LABEL[b]} | ${n(t.raw)} | ${n(t.only[b])} | ${n(t.raw - t.only[b])} (${pct(t.only[b], t.raw)}) |`);
  L.push("", "## Kumulativ (nacheinander)", "");
  L.push("| Stufe | Tokens | Einsparung ggü. roh |", "|---|---:|---:|");
  L.push(`| Roh | ${n(t.raw)} | – |`);
  let label = "";
  for (const b of BRICKS) {
    label = label ? `${label} + ${LABEL[b]}` : LABEL[b];
    L.push(`| ${label} | ${n(t.cumulative[b])} | ${pct(t.cumulative[b], t.raw)} |`);
  }
  L.push(`| Kurzfassung je Notiz (statt Volltext) | ${n(t.summary)} | ${pct(t.summary, t.raw)} |`);
  const areas = new Map<string, { files: number; raw: number; compact: number; summary: number }>();
  for (const m of ms) {
    const parts = m.path.split("/");
    const key = parts.length > 1 ? parts.slice(0, Math.min(2, parts.length - 1)).join("/") : "(Wurzel)";
    const a = areas.get(key) ?? { files: 0, raw: 0, compact: 0, summary: 0 };
    a.files++; a.raw += m.raw; a.compact += m.cumulative.slim; a.summary += m.summary;
    areas.set(key, a);
  }
  L.push("", "## Je Bereich", "");
  L.push("| Bereich | Dateien | roh | kompakt | Einsparung | Kurzfassung |", "|---|---:|---:|---:|---:|---:|");
  for (const [k, a] of [...areas].sort((x, y) => y[1].raw - x[1].raw)) {
    L.push(`| ${k} | ${a.files} | ${n(a.raw)} | ${n(a.compact)} | ${pct(a.compact, a.raw)} | ${n(a.summary)} |`);
  }
  if (!opts.paths) return L.join("\n") + "\n";
  const top = [...ms].sort((a, b) => (b.raw - b.cumulative.slim) - (a.raw - a.cumulative.slim)).slice(0, 10);
  L.push("", "## Größte Einsparungen (absolut)", "");
  L.push("| Datei | roh | kompakt | Einsparung |", "|---|---:|---:|---:|");
  for (const m of top) L.push(`| ${m.path} | ${n(m.raw)} | ${n(m.cumulative.slim)} | ${pct(m.cumulative.slim, m.raw)} |`);
  return L.join("\n") + "\n";
}
