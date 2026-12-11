import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Store, hashEmbedder, Library, createApp, type Providers } from "@brainmeter/server";
import { BrainmeterClient, parseUIStream, tokenLine, vaultFile, type StreamEvent, type Usage } from "../src/client";

const EX = join(import.meta.dir, "../../../examples/notes");

function streamOf(text: string, pieces = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const step = Math.ceil(bytes.length / pieces);
  let i = 0;
  return new ReadableStream({ pull(c) { if (i >= bytes.length) return c.close(); c.enqueue(bytes.slice(i, i += step)); } });
}

async function collect(gen: AsyncGenerator<StreamEvent>) { const out: StreamEvent[] = []; for await (const e of gen) out.push(e); return out; }

describe("parseUIStream", () => {
  test("reads text, sources, usage and errors across chunk borders", async () => {
    const sse = [
      `data: {"type":"start"}`,
      `data: {"type":"data-sources","data":[{"id":"1","path":"n/a.md","title":"A","heading":"","score":0.9}]}`,
      `data: {"type":"text-delta","id":"t","delta":"Hello "}`,
      `data: {"type":"text-delta","id":"t","delta":"wörld"}`,
      `data: {"type":"error","errorText":"boom"}`,
      `data: [DONE]`,
    ].join("\n\n") + "\n\n";
    const evs = await collect(parseUIStream(streamOf(sse)));
    expect(evs.map((e) => e.type)).toEqual(["sources", "text", "text", "error"]);
    expect(evs.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Hello wörld");
  });
});

test("vaultFile only maps links of this vault", () => {
  const s = { id: "1", path: "x/y.md", title: "", heading: "", score: 1, obsidian: "obsidian://open?vault=My%20Vault&file=Garden%2FCompost.md" };
  expect(vaultFile(s, "My Vault")).toBe("Garden/Compost.md");
  expect(vaultFile(s, "Other")).toBeNull();
  expect(vaultFile({ ...s, obsidian: undefined }, "My Vault")).toBeNull();
});

test("tokenLine", () => {
  const u: Usage = { model: "m", mode: "compact", usage: { inputTokens: 1200, outputTokens: 80, source: "model" }, estimate: { prompt: 1000, rawPrompt: 1100, compactPrompt: 1000, fullVault: 100000 } };
  expect(tokenLine(u)).toBe("1,200 in · 80 out · compact −9.1 % vs. raw · −99.0 % vs. whole collection · m");
});

describe("against a brainmeter server", () => {
  const vault = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-obs-"));
  cpSync(EX, join(vault, "notes"), { recursive: true });
  mkdirSync(join(vault, ".obsidian"));
  const fake: Providers = {
    async list() { return [{ id: "fake:echo", provider: "ollama", label: "fake", available: true }]; },
    stream() {
      async function* gen() { yield "Take "; yield "tram 28 [1]."; }
      return { textStream: gen(), usage: Promise.resolve({ inputTokens: 321, outputTokens: 9, source: "model" as const }) };
    },
  };
  const store = new Store(":memory:");
  const library = new Library(store, hashEmbedder(), null);
  const app = createApp({ store, embedder: hashEmbedder(), providers: fake, defaultModel: "fake:echo", library });
  const client = new BrainmeterClient("http://brain.test/", async (input, init) => app.request(input.replace("http://brain.test", ""), init));

  test("adds the vault once, then asks with sources that open in the vault", async () => {
    expect(await client.addFolder(vault)).toEqual({ added: true });
    expect(await client.addFolder(vault)).toEqual({ added: false });
    await library.idle();
    expect((await client.health()).notes).toBe(12);
    const evs = await collect(client.ask([{ role: "user", content: "Which tram in Lisbon?" }], { mode: "compact" }));
    const text = evs.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
    expect(text).toBe("Take tram 28 [1].");
    const sources = (evs.find((e) => e.type === "sources") as { sources: { path: string; obsidian?: string }[] }).sources;
    expect(vaultFile(sources[0] as never, basename(vault))).toBe("notes/travel/lisbon-trip.md");
    const usage = (evs.find((e) => e.type === "usage") as { usage: Usage }).usage;
    expect(usage.usage.inputTokens).toBe(321);
    library.close();
  });

  test("server errors become exceptions", async () => {
    await expect(collect(client.ask([]))).rejects.toThrow("no question");
  });
});
