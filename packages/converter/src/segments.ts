export type Segment =
  | { kind: "text"; lines: string[] }
  | { kind: "code"; lines: string[] }
  | { kind: "table"; lines: string[] };

const FENCE = /^\s*(```|~~~)/;
const TABLE_LINE = /^\s*\|.*\|\s*$/;

/** Splits a markdown body into text, fenced code and pipe tables. */
export function segment(body: string): Segment[] {
  const out: Segment[] = [];
  const lines = body.split("\n");
  let i = 0;
  const push = (kind: Segment["kind"], line: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "text") last.lines.push(line);
    else out.push({ kind, lines: [line] } as Segment);
  };
  while (i < lines.length) {
    const line = lines[i]!;
    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[1]!;
      const block = [line];
      i++;
      while (i < lines.length) {
        block.push(lines[i]!);
        if (lines[i]!.trim().startsWith(marker)) { i++; break; }
        i++;
      }
      out.push({ kind: "code", lines: block });
      continue;
    }
    if (TABLE_LINE.test(line) && i + 1 < lines.length && isSeparator(lines[i + 1]!)) {
      const block = [line, lines[i + 1]!];
      i += 2;
      while (i < lines.length && TABLE_LINE.test(lines[i]!)) block.push(lines[i++]!);
      out.push({ kind: "table", lines: block });
      continue;
    }
    push("text", line);
    i++;
  }
  return out;
}

export function isSeparator(line: string): boolean {
  return /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/.test(line) && line.includes("-");
}

export function join(segments: Segment[]): string {
  return segments.map((s) => s.lines.join("\n")).join("\n");
}
