import { describe, expect, test } from "bun:test";
import { convertNote } from "../src/convert";
import { summarize } from "../src/summary";

describe("Obsidian syntax", () => {
  const md = [
    "# Garden",
    "See [[Compost#Ratios|the ratios]] and [[Compost#Layers]] or [[#Watering]].",
    "Also [[Seeds#^b1]] and ==important== text. ^abc123",
    "![[photo.png|300]]",
    "![[Soil basics]]",
    "%% private remark %%",
    "%%",
    "multi-line",
    "comment",
    "%%",
    "> [!tip]- Morning",
    "> Water before 9.",
    "> [!warning]",
    "> Frost.",
  ].join("\n");
  const out = convertNote(md);

  test("wiki links keep the readable target", () => {
    expect(out).toContain("See the ratios and Compost › Layers or Watering.");
    expect(out).toContain("Also Seeds and important text.");
    expect(out).not.toContain("^abc123");
  });

  test("attachments vanish, embedded notes stay as a reference", () => {
    expect(out).not.toContain("photo.png");
    expect(out).toContain("Soil basics");
  });

  test("comments are removed", () => {
    expect(out).not.toContain("private remark");
    expect(out).not.toContain("multi-line");
  });

  test("callout headers become readable labels", () => {
    expect(out).toContain("> Tip: Morning");
    expect(out).toContain("> Warning");
    expect(out).not.toContain("[!");
  });

  test("summary lists aliases and falls back to inline tags", () => {
    const s = summarize("garden.md", "---\naliases: [Yard, Plot]\n---\n# Garden\nNotes about #plants and #soil/clay.\n");
    expect(s.text).toContain("aliases: Yard, Plot");
    expect(s.text).toContain("tags: plants,soil/clay");
  });
});
