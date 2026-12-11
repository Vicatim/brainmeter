import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Store, hashEmbedder, Library } from "@brainmeter/server";
import { createMcpServer } from "../src/index";

const EX = join(import.meta.dir, "../../../examples/notes");
const text = (r: any) => (r.content as { type: string; text: string }[]).map((c) => c.text).join("");

describe("mcp tools (in memory)", () => {
  const store = new Store();
  const embedder = hashEmbedder();
  const library = new Library(store, embedder, null, { folderPaths: [EX] });
  const client = new Client({ name: "test", version: "1" });

  beforeAll(async () => {
    await library.indexAll();
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer({ store, embedder, library }).connect(a);
    await client.connect(b);
  });
  afterAll(() => library.close());

  test("lists four read-only tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_note", "list_notes", "search_notes", "token_stats"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  test("search_notes returns compact sections with sources and a token line", async () => {
    const r = await client.callTool({ name: "search_notes", arguments: { query: "Which tram in Lisbon?", k: 3 } });
    expect(text(r)).toContain("[1] notes/travel/lisbon-trip.md");
    expect(text(r)).toMatch(/tokens: [\d,]+ \(compact\) · raw sections [\d,]+ · whole collection [\d,]+/);
    const s = r.structuredContent as any;
    expect(s.sources).toHaveLength(3);
    expect(s.tokens.result).toBeLessThan(s.tokens.rawSections);
    const raw = await client.callTool({ name: "search_notes", arguments: { query: "Which tram in Lisbon?", k: 3, format: "raw" } });
    expect((raw.structuredContent as any).tokens.result).toBe(s.tokens.rawSections);
  });

  test("get_note in three formats, short paths work, unknown path is an error", async () => {
    const compact = await client.callTool({ name: "get_note", arguments: { path: "cooking/bread.md" } });
    expect(text(compact)).toContain("tags[3]: cooking,baking,sourdough");
    const raw = await client.callTool({ name: "get_note", arguments: { path: "notes/cooking/bread.md", format: "raw" } });
    expect(text(raw)).toContain("tags: [cooking, baking, sourdough]");
    const sum = await client.callTool({ name: "get_note", arguments: { path: "cooking/bread.md", format: "summary" } });
    expect(text(sum)).toContain("teile: Ingredients; Steps");
    const missing = await client.callTool({ name: "get_note", arguments: { path: "nope.md" } });
    expect(missing.isError).toBe(true);
  });

  test("list_notes and token_stats", async () => {
    const l = await client.callTool({ name: "list_notes", arguments: { prefix: "notes/tech" } });
    expect((l.structuredContent as any).total).toBe(4);
    const t = await client.callTool({ name: "token_stats", arguments: {} });
    expect((t.structuredContent as any).notes).toBe(12);
    expect(text(t)).toContain("compact");
  });

  test("invalid arguments are rejected", async () => {
    const r = await client.callTool({ name: "search_notes", arguments: { query: "", k: 99 } });
    expect(r.isError).toBe(true);
  });
});

// an empty env file, so a developer's .env never leaks into the test (no /dev/null on Windows)
const devNull = process.platform === "win32" ? "NUL" : "/dev/null";

test("stdio: the real entry point answers over stdin/stdout, logs only to stderr", async () => {
  const env = { ...process.env, NOTES_DIR: EX, BRAIN_DB: ":memory:", EMBEDDER: "hash" } as Record<string, string>;
  const transport = new StdioClientTransport({ command: process.execPath, args: [`--env-file=${devNull}`, join(import.meta.dir, "../src/main.ts")], env, stderr: "pipe" });
  const client = new Client({ name: "stdio-test", version: "1" });
  await client.connect(transport);
  const r = await client.callTool({ name: "token_stats", arguments: {} });
  expect((r.structuredContent as any).notes).toBe(12);
  await client.close();
}, 30_000);
