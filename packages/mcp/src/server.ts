import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { countTokens } from "@brainmeter/converter";
import { search, buildContext, type Embedder, type Library, type Store } from "@brainmeter/server";

export interface McpDeps { store: Store; embedder: Embedder; library: Library; version?: string }

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole ? `${((1 - part / whole) * 100).toFixed(1)}%` : "–");

/**
 * MCP server over the same index as the web app. Every tool result ends with a
 * token line: what this result costs, what the raw alternative would have cost.
 * Read-only: no tool writes notes.
 */
export function createMcpServer({ store, embedder, library, version = "0.1.0" }: McpDeps): McpServer {
  const server = new McpServer(
    { name: "brainmeter", version },
    { instructions: "Search the user's Markdown notes. Prefer search_notes (compact sections with sources) over get_note; every result reports its token cost." },
  );

  server.registerTool("search_notes", {
    title: "Search notes",
    description: "Find the note sections that best match a question. Returns the sections (compact format by default) with numbered sources and the token cost compared to raw sections and to the whole collection.",
    inputSchema: {
      query: z.string().min(1).describe("The question or keywords"),
      k: z.number().int().min(1).max(20).optional().describe("Number of sections (default from settings)"),
      format: z.enum(["compact", "raw"]).optional().describe("compact (default) saves tokens; raw returns the original Markdown"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ query, k, format }) => {
    if (!store.stats().notes) return { content: [{ type: "text", text: "No notes indexed yet. Add a folder in the brainmeter settings or set NOTES_DIR." }], isError: true };
    const result = await search(store, embedder, query, { k: k ?? library.settings.topK, notes: library.settings.topNotes });
    const mode = format ?? "compact";
    const ctx = buildContext(result, mode);
    const raw = mode === "raw" ? ctx : buildContext(result, "raw");
    const vault = store.stats().raw_tokens;
    const footer = `\n\n---\ntokens: ${fmt(ctx.tokens)} (${mode}) · raw sections ${fmt(raw.tokens)} · whole collection ${fmt(vault)} · saved ${pct(ctx.tokens, raw.tokens)} vs. raw, ${pct(ctx.tokens, vault)} vs. collection`;
    return {
      content: [{ type: "text", text: ctx.text + footer }],
      // Some clients (Claude Code) pass only structuredContent to the model: it must carry the text too.
      structuredContent: { text: ctx.text, sources: ctx.sources, tokens: { result: ctx.tokens, rawSections: raw.tokens, collection: vault }, format: mode, tokenLine: footer.trim().replace(/^---\n/, "") },
    };
  });

  server.registerTool("get_note", {
    title: "Get a note",
    description: "Return one note by its path (as shown in search results), as compact text, raw Markdown or its short summary.",
    inputSchema: {
      path: z.string().min(1).describe("Note path, e.g. notes/cooking/bread.md"),
      format: z.enum(["compact", "raw", "summary"]).optional().describe("compact (default), raw or summary"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ path, format }) => {
    const row = store.notes().find((n) => n.path === path) ?? store.notes().find((n) => n.path.endsWith("/" + path));
    if (!row) return { content: [{ type: "text", text: `No note at ${path}. Use list_notes or search_notes to find paths.` }], isError: true };
    const note = store.note(row.id)!;
    const f = format ?? "compact";
    const text = f === "raw" ? note.raw : f === "summary" ? note.summary : note.compact;
    const tokens = f === "raw" ? note.raw_tokens : f === "summary" ? note.summary_tokens : note.compact_tokens;
    return {
      content: [{ type: "text", text: `${text}\n\n---\ntokens: ${fmt(tokens)} (${f}) · raw ${fmt(note.raw_tokens)} · saved ${pct(tokens, note.raw_tokens)}` }],
      structuredContent: { path: note.path, title: note.title, format: f, text, tokens, rawTokens: note.raw_tokens },
    };
  });

  server.registerTool("list_notes", {
    title: "List notes",
    description: "List indexed notes (path, title, raw and compact tokens), optionally only below a folder prefix.",
    inputSchema: {
      prefix: z.string().optional().describe("Only paths starting with this, e.g. notes/cooking"),
      limit: z.number().int().min(1).max(500).optional().describe("Default 100"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ prefix, limit }) => {
    const all = store.notes().filter((n) => !prefix || n.path.startsWith(prefix));
    const rows = all.slice(0, limit ?? 100);
    const lines = rows.map((n) => `${n.path} | ${n.title} | ${n.raw_tokens} → ${n.compact_tokens}`);
    const text = `[${rows.length}/${all.length}] path | title | raw → compact tokens\n${lines.join("\n")}`;
    return {
      content: [{ type: "text", text: `${text}\n\n---\ntokens: ${fmt(countTokens(text))}` }],
      structuredContent: { total: all.length, notes: rows.map((n) => ({ path: n.path, title: n.title, rawTokens: n.raw_tokens, compactTokens: n.compact_tokens })) },
    };
  });

  server.registerTool("token_stats", {
    title: "Token statistics",
    description: "Size of the indexed collection in tokens: raw, compact format and summaries, with the savings.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    const s = store.stats();
    const text = [
      `notes ${fmt(s.notes)} · sections ${fmt(s.chunks)} · folders ${library.settings.folders.map((f) => f.label).join(", ") || "none"}`,
      `raw ${fmt(s.raw_tokens)} tokens`,
      `compact ${fmt(s.compact_tokens)} tokens (−${pct(s.compact_tokens, s.raw_tokens)})`,
      `summaries ${fmt(s.summary_tokens)} tokens (−${pct(s.summary_tokens, s.raw_tokens)})`,
      `embeddings ${embedder.id}`,
    ].join("\n");
    return { content: [{ type: "text", text }], structuredContent: { ...s, embedder: embedder.id } };
  });

  return server;
}
