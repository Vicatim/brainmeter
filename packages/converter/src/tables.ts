import { encode } from "@toon-format/toon";

export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (c === "|") { cells.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

/** Converts a markdown pipe table (header, separator, rows) to a TOON tabular array. */
export function tableToToon(lines: string[], cell: (s: string) => string = (s) => s): string {
  const body = lines.slice(2).map((l) => splitRow(l).map(cell));
  const width = Math.max(splitRow(lines[0]!).length, ...body.map((r) => r.length));
  const header = splitRow(lines[0]!).map(cell);
  while (header.length < width) header.push(""); // rows wider than the header keep their cells
  const seen = new Map<string, number>();
  const keys = header.map((h, i) => {
    let k = h || `c${i + 1}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    if (n > 0) k = `${k}_${n + 1}`;
    return k;
  });
  const rows = body.map((cells) => {
    const row: Record<string, string | number> = {};
    keys.forEach((k, i) => { row[k] = asValue(cells[i] ?? ""); });
    return row;
  });
  return encode(rows);
}

/** Numbers that survive a round trip are stored unquoted ("1" → 1, but "01" stays text). */
function asValue(s: string): string | number {
  if (s !== "" && /^-?\d+(\.\d+)?$/.test(s) && String(Number(s)) === s) return Number(s);
  return s;
}
