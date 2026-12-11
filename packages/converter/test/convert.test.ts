import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { convertNote, summarize, countTokens, measureNote, totals } from "../src/index";
import { tableToToon, splitRow } from "../src/tables";
import { segment } from "../src/segments";

const EX = join(import.meta.dir, "../../../examples/notes");
const read = (p: string) => readFileSync(join(EX, p), "utf8");

describe("tables", () => {
  test("pipe table becomes TOON tabular array", () => {
    const toon = tableToToon(["| A | B |", "|---|---|", "| 1 | x, y |", "| 2 | z |"]);
    expect(toon).toBe('[2]{A,B}:\n  1,"x, y"\n  2,z');
  });
  test("escaped pipes and empty headers", () => {
    expect(splitRow("| a \\| b | c |")).toEqual(["a | b", "c"]);
    expect(tableToToon(["| | A | A |", "|-|-|-|", "| 1 | 2 | 3 |"])).toContain("{c1,A,A_2}");
  });
});

test("rows wider than the header keep every cell", () => {
  expect(tableToToon(["| A |", "|---|", "| 1 | extra |"])).toBe("[1]{A,c2}:\n  1,extra");
});

describe("convertNote", () => {
  const bread = read("cooking/bread.md");
  const out = convertNote(bread);
  test("frontmatter as TOON", () => {
    expect(out).toStartWith("title: Sourdough bread\ntags[3]: cooking,baking,sourdough\ncreated: 2026-03-14\n---\n");
  });
  test("keeps every fact of the table", () => {
    for (const v of ["Flour (type 550)", "500 g", "strong flour works best", "lukewarm", "Salt", "10 g"]) expect(out).toContain(v);
    expect(out).toContain("[4]{Ingredient,Amount,Note}:");
  });
  test("slims emphasis, links and rules", () => {
    expect(out).not.toContain("**");
    expect(out).toContain("See the starter note for how to keep the starter alive.");
    expect(out).not.toMatch(/^---$\n> Tip/m);
    expect(out).not.toContain("\n\n");
  });
  test("code blocks stay untouched", () => {
    const git = convertNote(read("tech/git-cheatsheet.md"));
    expect(git).toContain("git reset --soft HEAD~1   # **not** a hard reset");
    expect(git).toContain("More at https://git-scm.com/docs.");
  });
  test("images keep alt text, comments go", () => {
    const s = convertNote(read("cooking/starter.md"));
    expect(s).toContain("[Bild: jar with starter]");
    expect(s).not.toContain("TODO");
    expect(s).toContain("- Keep it at room temperature");
  });
  test("compact is smaller than raw for every example", () => {
    for (const p of ["cooking/bread.md", "cooking/starter.md", "tech/git-cheatsheet.md"]) {
      const md = read(p);
      expect(countTokens(convertNote(md))).toBeLessThan(countTokens(md));
    }
  });
  test("all bricks off returns the note unchanged", () => {
    expect(convertNote(bread, {})).toBe(bread);
  });
  test("tables inside code fences are not converted", () => {
    const md = "```\n| a | b |\n|---|---|\n| 1 | 2 |\n```\n";
    expect(segment(md).map((s) => s.kind)).toEqual(["code", "text"]);
    expect(convertNote(md)).toContain("| a | b |");
  });
});

describe("summary and measure", () => {
  test("summary has title, tags and outline", () => {
    const s = summarize("cooking/bread.md", read("cooking/bread.md"));
    expect(s.title).toBe("Sourdough bread");
    expect(s.text).toContain("tags: cooking,baking,sourdough");
    expect(s.text).toContain("teile: Ingredients; Steps");
  });
  test("measure sums per brick", () => {
    const m = ["cooking/bread.md", "tech/git-cheatsheet.md"].map((p) => measureNote(p, read(p)));
    const t = totals(m);
    expect(t.files).toBe(2);
    expect(t.cumulative.slim).toBeLessThan(t.raw);
    expect(t.only.tables).toBeLessThan(t.raw);
    expect(t.withTables).toBe(2);
  });
});
