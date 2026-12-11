import { countTokens } from "./tokens";
import { convertNote, ALL, type ConvertOptions } from "./convert";
import { summarize } from "./summary";

export interface FileMeasure {
  path: string;
  raw: number;
  /** Each brick applied alone. */
  only: Record<Brick, number>;
  /** Bricks applied one after another (frontmatter → tables → slim). */
  cumulative: Record<Brick, number>;
  summary: number;
  hasFrontmatter: boolean;
  tables: number;
}

export const BRICKS = ["frontmatter", "tables", "slim"] as const;
export type Brick = (typeof BRICKS)[number];

export function measureNote(path: string, md: string): FileMeasure {
  const raw = countTokens(md);
  const only = {} as Record<Brick, number>;
  const cumulative = {} as Record<Brick, number>;
  const acc: ConvertOptions = {};
  for (const b of BRICKS) {
    only[b] = countTokens(convertNote(md, { [b]: true }));
    acc[b] = true;
    cumulative[b] = countTokens(convertNote(md, { ...acc }));
  }
  return {
    path,
    raw,
    only,
    cumulative,
    summary: countTokens(summarize(path, md).text),
    hasFrontmatter: /^---\r?\n/.test(md),
    tables: (md.match(/^\s*\|?(\s*:?-{2,}:?\s*\|)+/gm) ?? []).length,
  };
}

export interface Totals {
  files: number;
  raw: number;
  only: Record<Brick, number>;
  cumulative: Record<Brick, number>;
  summary: number;
  withFrontmatter: number;
  withTables: number;
}

export function totals(ms: FileMeasure[]): Totals {
  const t: Totals = {
    files: ms.length, raw: 0, summary: 0, withFrontmatter: 0, withTables: 0,
    only: { frontmatter: 0, tables: 0, slim: 0 }, cumulative: { frontmatter: 0, tables: 0, slim: 0 },
  };
  for (const m of ms) {
    t.raw += m.raw;
    t.summary += m.summary;
    if (m.hasFrontmatter) t.withFrontmatter++;
    if (m.tables) t.withTables++;
    for (const b of BRICKS) { t.only[b] += m.only[b]; t.cumulative[b] += m.cumulative[b]; }
  }
  return t;
}

export { ALL };
