import { describe, expect, test, beforeAll } from "bun:test";
import { join } from "node:path";
import { mkdtempSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { readUIMessageStream } from "ai";
import { Store, hashEmbedder, search, buildContext, promptTokens, createApp, chunkNote, messageText, Library, type Providers } from "../src/index";
import { parseLine, claudeCliArgs, flatten } from "../src/claude-cli";

const EX = join(import.meta.dir, "../../../examples/notes");
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-srv-"));
const embedder = hashEmbedder();

describe("chunking", () => {
  test("splits at headings, keeps frontmatter in the first chunk, ignores # in code", () => {
    const md = "---\ntitle: T\n---\n# T\nintro\n## A\ntext a\n```\n# not a heading\n```\n## B\ntext b\n";
    const c = chunkNote(md);
    expect(c.map((x) => x.heading)).toEqual(["T", "A", "B"]);
    expect(c[0]!.raw).toStartWith("---\ntitle: T");
    expect(c[1]!.raw).toContain("# not a heading");
  });
});

describe("store and search", () => {
  const store = new Store(join(tmp(), "t.sqlite"));
  beforeAll(async () => { await store.index(EX, embedder); });

  test("indexes all example notes with token counts", () => {
    const s = store.stats();
    expect(s.notes).toBe(12);
    expect(s.chunks).toBeGreaterThan(30);
    expect(s.compact_tokens).toBeLessThan(s.raw_tokens);
    expect(s.summary_tokens).toBeLessThan(s.compact_tokens);
  });

  test("finds the right note", async () => {
    const r = await search(store, embedder, "Which tram should I take in Lisbon?");
    expect(r.hits[0]!.note.path).toBe("travel/lisbon-trip.md");
    const r2 = await search(store, embedder, "how much water for sourdough bread");
    expect(r2.notes.map((n) => n.note.path)).toContain("cooking/bread.md");
  });

  test("compact context is smaller than raw for the same hits", async () => {
    const r = await search(store, embedder, "docker volumes for databases");
    const raw = buildContext(r, "raw");
    const compact = buildContext(r, "compact");
    expect(compact.sources.map((s) => s.path)).toEqual(raw.sources.map((s) => s.path));
    expect(compact.tokens).toBeLessThan(raw.tokens);
    expect(promptTokens("q", raw)).toBeGreaterThan(0);
  });

  test("re-index skips unchanged files and picks up new ones", async () => {
    const dir = tmp();
    cpSync(EX, dir, { recursive: true });
    const s = new Store(join(tmp(), "r.sqlite"));
    expect((await s.index(dir, embedder)).added).toBe(12);
    expect((await s.index(dir, embedder)).added).toBe(0);
    mkdirSync(join(dir, "new"));
    writeFileSync(join(dir, "new/x.md"), "# X\nhello world\n");
    const r = await s.index(dir, embedder);
    expect(r.added).toBe(1);
    expect(s.stats().notes).toBe(13);
  });
});

describe("claude -p adapter", () => {
  test("args disable tools, MCP and sessions", () => {
    const a = claudeCliArgs("sonnet", "sys");
    expect(a).toContain("--no-session-persistence");
    expect(a[a.indexOf("--tools") + 1]).toBe("");
    expect(a).toContain("--strict-mcp-config");
  });
  test("parses deltas and the final usage", () => {
    expect(parseLine(JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } } }))).toEqual({ text: "Hi" });
    const r = parseLine(JSON.stringify({ type: "result", is_error: false, total_cost_usd: 0.01, usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 3 } }));
    expect(r.usage).toEqual({ inputTokens: 15, outputTokens: 3, source: "model", costUsd: 0.01 });
    expect(parseLine("not json")).toEqual({});
  });
  test("flattens history", () => {
    expect(flatten([{ role: "user", content: "a" }])).toBe("a");
    expect(flatten([{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }])).toBe("User: a\n\nAssistant: b\n\nUser: c");
  });
});

describe("http api", () => {
  const store = new Store(":memory:");
  let lastSystem = "";
  const fake: Providers = {
    async list() { return [{ id: "fake:echo", provider: "ollama", label: "fake", available: true }]; },
    stream(_id, system) {
      lastSystem = system;
      async function* gen() { yield "Take "; yield "tram 12 [1]."; }
      return { textStream: gen(), usage: Promise.resolve({ inputTokens: 123, outputTokens: 7, source: "model" as const }) };
    },
  };
  const library = new Library(store, embedder, null, { folderPaths: [EX] });
  const app = createApp({ store, embedder, providers: fake, defaultModel: "fake:echo", library });

  test("index, stats, notes, search", async () => {
    expect((await (await app.request("/api/index", { method: "POST" })).json()).notes.added).toBe(12);
    const notes = await (await app.request("/api/notes")).json();
    expect(notes.length).toBe(12);
    const one = await (await app.request(`/api/notes/${notes[0].id}`)).json();
    expect(one.compact.length).toBeLessThan(one.raw.length);
    const s = await (await app.request("/api/search?q=" + encodeURIComponent("tram in Lisbon"))).json();
    expect(s.sources[0].path).toBe("notes/travel/lisbon-trip.md");
    expect(s.tokens.compact).toBeLessThan(s.tokens.fullVault);
  });

  test("CORS only for Obsidian", async () => {
    const pre = await app.request("/api/chat", { method: "OPTIONS", headers: { origin: "app://obsidian.md", "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
    expect(pre.headers.get("access-control-allow-origin")).toBe("app://obsidian.md");
    const other = await app.request("/api/health", { headers: { origin: "https://example.com" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("chat streams text, sources and usage as a UI message stream", async () => {
    const res = await app.request("/api/chat", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "compact", messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "Which tram in Lisbon?" }] }] }),
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    let last: any;
    const chunks = res.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream<string, any>({
      buf: "",
      transform(t: string, ctl: TransformStreamDefaultController<any>) {
        (this as any).buf += t;
        const parts = (this as any).buf.split("\n\n"); (this as any).buf = parts.pop();
        for (const p of parts) { const d = p.replace(/^data: /, ""); if (d && d !== "[DONE]") ctl.enqueue(JSON.parse(d)); }
      },
    } as any));
    for await (const m of readUIMessageStream({ stream: chunks })) last = m;
    expect(messageText(last)).toBe("Take tram 12 [1].");
    expect(last.parts.some((p: any) => p.type === "source-document" && p.filename === "notes/travel/lisbon-trip.md")).toBe(true);
    const usage = last.parts.find((p: any) => p.type === "data-usage").data;
    expect(usage.usage.inputTokens).toBe(123);
    expect(usage.estimate.compactPrompt).toBeLessThanOrEqual(usage.estimate.rawPrompt);
    expect(lastSystem).toContain("[1] notes/travel/lisbon-trip.md");
  });

  test("models endpoint", async () => {
    const m = await (await app.request("/api/models")).json();
    expect(m.default).toBe("fake:echo");
  });
});

describe("providers", () => {
  const { pickDefault, createProviders, loadConfig } = require("../src/index");
  test("default: API key > Claude Code subscription > local", () => {
    const m = (provider: string, available = true) => ({ id: `${provider}:x`, provider, label: "", available });
    expect(pickDefault([m("ollama"), m("claude-cli"), m("anthropic", false)])).toBe("claude-cli:x");
    expect(pickDefault([m("ollama"), m("claude-cli"), m("anthropic")])).toBe("anthropic:x");
    expect(pickDefault([m("ollama"), m("claude-cli", false)])).toBe("ollama:x");
  });
  test("API providers only with keys; claude -p can be switched off", async () => {
    const off = createProviders(loadConfig({ OLLAMA_BASE_URL: "http://127.0.0.1:9", CLAUDE_CLI_ENABLED: "0" }));
    const list = await off.list();
    expect(list.find((x: any) => x.provider === "anthropic").available).toBe(false);
    expect(list.some((x: any) => x.provider === "claude-cli")).toBe(false);
    expect(() => off.stream("claude-cli:sonnet", "s", [])).toThrow(/disabled/);
    const withKey = createProviders(loadConfig({ OLLAMA_BASE_URL: "http://127.0.0.1:9", ANTHROPIC_API_KEY: "dummy-not-a-key", OPENAI_BASE_URL: "http://127.0.0.1:9/v1" }));
    const l2 = await withKey.list();
    expect(l2.find((x: any) => x.provider === "anthropic").available).toBe(true);
    expect(l2.some((x: any) => x.provider === "openai")).toBe(true);
    expect(l2.find((x: any) => x.provider === "claude-cli").label).toContain("your subscription");
  });
});
