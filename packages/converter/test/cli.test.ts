import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli";

test("convert writes compact notes, summaries and report", () => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-cli-"));
  const out = join(dir, "out");
  const report = join(dir, "report.md");
  const ex = join(import.meta.dir, "../../../examples/notes");
  expect(main(["convert", ex, "--out", out, "--report", report])).toBe(0);
  expect(existsSync(join(out, "cooking/bread.md"))).toBe(true);
  expect(readFileSync(join(out, "_summaries.md"), "utf8")).toContain("# Git cheat sheet");
  expect(readFileSync(report, "utf8")).toContain("| Tabellen → TOON |");
});
