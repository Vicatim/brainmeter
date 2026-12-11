import { Hono } from "hono";
import { cors } from "hono/cors";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { countTokens } from "@brainmeter/converter";
import type { Store } from "./store";
import type { Embedder } from "./embed";
import { estimateUsage, type ChatMessage, type Providers } from "./providers";
import { search } from "./search";
import { buildContext, promptTokens, SYSTEM_PROMPT, type Mode, type Source } from "./context";
import { SettingsError, type Library, type LibraryEvent } from "./library";
import { isLang, languageName, type Locales } from "./locales";
import { extract, InboxError, propose, renderNote, saveNote, folderTree } from "./inbox";

export interface AppDeps {
  store: Store; embedder: Embedder; providers: Providers; defaultModel: string; library: Library; locales?: Locales;
  /** Folder with the bundled example notes, offered in the setup. */
  examplesDir?: string;
  /** For tests: replaces fetch when importing links. */
  fetcher?: typeof fetch;
}

/**
 * The system prompt with the answer-language rule:
 * - default: the language of the question; the UI language only when the question has
 *   no clear language (a keyword, a name, code, a few characters);
 * - `alwaysUi`: always the UI language, whatever language the question and notes are in.
 */
export function systemPromptFor(lang?: string, opts: { alwaysUi?: boolean } = {}): string {
  if (!lang || !isLang(lang)) return SYSTEM_PROMPT;
  const name = languageName(lang);
  const rule = opts.alwaysUi
    ? `Always answer in ${name}, whatever language the question and the notes are in.`
    : `Answer in the language of the latest question, whatever language the notes are in. If the question has no clear language (only a keyword, a name, code or a few characters), answer in ${name}.`;
  return SYSTEM_PROMPT.replace("Answer in the language of the latest question.", rule);
}

interface UIPart { type: string; text?: string }
export const OBSIDIAN_ORIGINS = ["app://obsidian.md"];

interface UIMsg { role: "user" | "assistant" | "system"; parts?: UIPart[]; content?: string }

/** Text of a UI message (assistant-ui / AI SDK format) or a plain {role, content}. */
export function messageText(m: UIMsg): string {
  if (typeof m.content === "string") return m.content;
  return (m.parts ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
}

export function createApp(deps: AppDeps) {
  const { store, embedder, providers, library } = deps;
  const app = new Hono();
  // The Obsidian plugin runs in Obsidian's renderer (origin app://obsidian.md); only that origin gets CORS.
  app.use("/api/*", cors({ origin: OBSIDIAN_ORIGINS, allowHeaders: ["content-type"], allowMethods: ["GET", "POST", "PUT"] }));
  const opts = () => ({ k: library.settings.topK, notes: library.settings.topNotes });

  app.onError((e, c) => {
    if (e instanceof SettingsError || e instanceof InboxError) return c.json({ error: e.message }, 400);
    console.error(e);
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true, embedder: embedder.id, notes: store.stats().notes }));
  app.get("/api/models", async (c) => {
    const models = await providers.list();
    const preferred = library.settings.defaultModel;
    const def = preferred && models.some((m) => m.id === preferred && m.available) ? preferred : deps.defaultModel;
    return c.json({ default: def, mode: library.settings.mode, models });
  });
  app.get("/api/settings", (c) => c.json(library.settings));
  app.put("/api/settings", async (c) => c.json(await library.update(await c.req.json())));
  // ---- setup ----
  app.get("/api/setup", (c) => c.json({ done: library.settings.setupDone, folders: library.settings.folders.length, examplesDir: deps.examplesDir ?? null }));
  app.post("/api/models/test", async (c) => {
    const { model } = (await c.req.json().catch(() => ({}))) as { model?: string };
    const modelId = model || library.settings.defaultModel || deps.defaultModel;
    const t = Date.now();
    try {
      const run = providers.stream(modelId, "Reply with the single word OK.", [{ role: "user", content: "Connection test" }], AbortSignal.timeout(60_000));
      let text = "";
      for await (const d of run.textStream) text += d;
      return c.json({ ok: text.trim().length > 0, model: modelId, ms: Date.now() - t, reply: text.trim().slice(0, 80), usage: await run.usage });
    } catch (e) {
      return c.json({ ok: false, model: modelId, ms: Date.now() - t, error: e instanceof Error ? e.message : String(e) });
    }
  });
  /** Three notes to suggest first questions about: the ones with the most sections. */
  app.get("/api/setup/suggestions", (c) => {
    const rows = store.db.query(`SELECT n.title, n.path, COUNT(c.id) AS sections FROM notes n JOIN chunks c ON c.note_id = n.id
      GROUP BY n.id ORDER BY sections DESC, n.path LIMIT 12`).all() as { title: string; path: string; sections: number }[];
    const seen = new Set<string>();
    const picked = rows.filter((r) => { const dir = r.path.split("/").slice(0, -1).join("/"); if (seen.has(dir)) return false; seen.add(dir); return true; }).slice(0, 3);
    return c.json((picked.length >= 3 ? picked : rows.slice(0, 3)).map((r) => ({ title: r.title, path: r.path })));
  });

  // ---- inbox: nothing is written before the user confirms ----
  app.post("/api/inbox/extract", async (c) => c.json(await extract(await c.req.json(), deps.fetcher)));
  app.get("/api/inbox/folders", (c) => c.json(folderTree(library.settings.folders)));
  app.post("/api/inbox/propose", async (c) => {
    const { text, title, model, lang } = (await c.req.json()) as { text: string; title?: string; model?: string; lang?: string };
    if (!text?.trim()) return c.json({ error: "no text" }, 400);
    const modelId = model || library.settings.defaultModel || deps.defaultModel;
    return c.json(await propose(text, title ?? "", library.settings.folders, providers, modelId, lang, { alwaysUi: library.settings.answerInUiLanguage }));
  });
  app.post("/api/inbox/preview", async (c) => {
    const b = (await c.req.json()) as { title: string; tags: string[]; summary: string; body: string; source?: string };
    return c.json({ markdown: renderNote(b) });
  });
  app.post("/api/inbox/save", async (c) => {
    const b = (await c.req.json()) as { folder: string; filename: string; title: string; tags: string[]; summary: string; body: string; source?: string; confirm?: boolean };
    if (b.confirm !== true) return c.json({ error: "confirmation missing" }, 400);
    const saved = saveNote(library.settings.folders, b, renderNote(b));
    const folder = library.settings.folders.find((f) => f.label === b.folder.split("/")[0]);
    if (folder) void library.indexFolder(folder); // the watcher would do it too; this makes it immediate
    return c.json(saved, 201);
  });

  app.get("/api/locales", (c) => (deps.locales ? c.json(deps.locales.list()) : c.json([])));
  app.get("/api/locales/:lang", (c) => {
    const lang = c.req.param("lang");
    if (!deps.locales || !isLang(lang)) return c.json({ error: "unknown language" }, 400);
    return c.json({ lang, name: languageName(lang), ...deps.locales.get(lang) });
  });
  app.post("/api/locales/:lang/translate", async (c) => {
    const lang = c.req.param("lang");
    if (!deps.locales || !isLang(lang) || lang === "en") return c.json({ error: "unknown language" }, 400);
    const { model } = (await c.req.json().catch(() => ({}))) as { model?: string };
    const modelId = model || library.settings.defaultModel || deps.defaultModel;
    return c.json(await deps.locales.translateMissing(lang, providers, modelId, { signal: c.req.raw.signal }));
  });
  app.get("/api/status", (c) => c.json({ ...library.status(), stats: store.stats() }));

  /** Server-sent events: index runs and settings changes, so the UI can refresh. */
  app.get("/api/events", (c) => {
    let off: () => void = () => {};
    let ping: ReturnType<typeof setInterval>;
    const body = new ReadableStream({
      start(ctl) {
        const send = (e: LibraryEvent | { type: "hello" }) => ctl.enqueue(`data: ${JSON.stringify(e)}\n\n`);
        send({ type: "hello" });
        off = library.on(send);
        ping = setInterval(() => ctl.enqueue(": ping\n\n"), 25_000);
      },
      cancel() { off(); clearInterval(ping); },
    });
    c.req.raw.signal.addEventListener("abort", () => { off(); clearInterval(ping); });
    return new Response(body.pipeThrough(new TextEncoderStream()), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
  });
  app.get("/api/stats", (c) => c.json(store.stats()));
  app.get("/api/notes", (c) => c.json(store.notes()));
  app.get("/api/notes/:id", (c) => {
    const n = store.note(Number(c.req.param("id")));
    return n ? c.json(n) : c.json({ error: "not found" }, 404);
  });

  const linked = (sources: Source[]) => sources.map((s) => { const obsidian = library.obsidianUrl(s.path); return obsidian ? { ...s, obsidian } : s; });

  app.get("/api/search", async (c) => {
    const q = c.req.query("q") ?? "";
    if (!q.trim()) return c.json({ error: "q missing" }, 400);
    const r = await search(store, embedder, q, opts());
    const raw = buildContext(r, "raw");
    const compact = buildContext(r, "compact");
    return c.json({
      sources: linked(compact.sources),
      tokens: { raw: promptTokens(q, raw), compact: promptTokens(q, compact), fullVault: store.stats().raw_tokens },
    });
  });

  app.post("/api/index", async (c) => {
    if (!library.settings.folders.length) return c.json({ error: "no note folders configured (Settings or NOTES_DIR)" }, 400);
    return c.json(await library.indexAll());
  });

  app.post("/api/chat", async (c) => {
    const body = (await c.req.json()) as { messages: UIMsg[]; model?: string; mode?: Mode; lang?: string };
    const mode: Mode = body.mode === "raw" || body.mode === "compact" ? body.mode : library.settings.mode;
    const modelId = body.model || library.settings.defaultModel || deps.defaultModel;
    if (!Array.isArray(body.messages)) return c.json({ error: "messages missing" }, 400);
    const history: ChatMessage[] = body.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role as "user" | "assistant", content: messageText(m) }))
      .filter((m) => m.content.trim());
    const question = [...history].reverse().find((m) => m.role === "user")?.content ?? "";
    if (!question) return c.json({ error: "no question" }, 400);

    const stream = createUIMessageStream({
      onError: (e) => (e instanceof Error ? e.message : String(e)),
      execute: async ({ writer }) => {
        if (!store.stats().notes) throw new Error("No notes indexed yet. Add a folder in Settings.");
        const result = await search(store, embedder, question, opts());
        const ctx = buildContext(result, mode);
        const other = buildContext(result, mode === "raw" ? "compact" : "raw");
        for (const s of ctx.sources) {
          writer.write({ type: "source-document", sourceId: s.id, mediaType: "text/markdown", title: `${s.title}${s.heading ? " › " + s.heading : ""}`, filename: s.path });
        }
        writer.write({ type: "data-sources", data: linked(ctx.sources) });
        const system = `${systemPromptFor(body.lang, { alwaysUi: library.settings.answerInUiLanguage })}\n\n# Notes\n\n${ctx.text}`;
        const run = providers.stream(modelId, system, history, c.req.raw.signal);
        const id = "answer";
        writer.write({ type: "text-start", id });
        let answer = "";
        for await (const delta of run.textStream) {
          answer += delta;
          writer.write({ type: "text-delta", id, delta });
        }
        writer.write({ type: "text-end", id });
        const historyTokens = history.slice(0, -1).reduce((s, m) => s + countTokens(m.content), 0);
        const usage = (await run.usage) ?? estimateUsage(system + history.map((m) => m.content).join("\n"), answer);
        writer.write({
          type: "data-usage",
          data: {
            model: modelId, mode, usage,
            estimate: {
              prompt: promptTokens(question, ctx) + historyTokens,
              rawPrompt: promptTokens(question, mode === "raw" ? ctx : other) + historyTokens,
              compactPrompt: promptTokens(question, mode === "compact" ? ctx : other) + historyTokens,
              fullVault: store.stats().raw_tokens,
            },
          },
        });
      },
    });
    return createUIMessageStreamResponse({ stream });
  });

  return app;
}
