// Talks to a running brainmeter server. No Obsidian imports here, so it can be unit tested.

export interface Source { id: string; path: string; title: string; heading: string; score: number; obsidian?: string }
export interface Usage {
  model: string;
  mode: "raw" | "compact";
  usage: { inputTokens: number; outputTokens: number; source: "model" | "estimate"; costUsd?: number };
  estimate: { prompt: number; rawPrompt: number; compactPrompt: number; fullVault: number };
}
export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "sources"; sources: Source[] }
  | { type: "usage"; usage: Usage }
  | { type: "error"; message: string };

export interface ChatTurn { role: "user" | "assistant"; content: string }
export interface Model { id: string; label?: string; available?: boolean }

/**
 * Reads an AI SDK UI message stream (server-sent events, one JSON chunk per `data:` line)
 * and yields the parts this plugin shows.
 */
export async function* parseUIStream(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    buf += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      const ev = parseLine(line);
      if (ev) yield ev;
    }
    if (done) break;
  }
  const last = parseLine(buf.trim());
  if (last) yield last;
}

function parseLine(line: string): StreamEvent | null {
  if (!line.startsWith("data:")) return null;
  const payload = line.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;
  let chunk: { type?: string; delta?: string; data?: unknown; errorText?: string };
  try { chunk = JSON.parse(payload); } catch { return null; }
  switch (chunk.type) {
    case "text-delta": return { type: "text", delta: chunk.delta ?? "" };
    case "data-sources": return { type: "sources", sources: (chunk.data as Source[]) ?? [] };
    case "data-usage": return { type: "usage", usage: chunk.data as Usage };
    case "error": return { type: "error", message: chunk.errorText ?? "unknown error" };
    default: return null;
  }
}

/** Vault-relative file of a source, when the server linked it to this vault. */
export function vaultFile(source: Source, vaultName: string): string | null {
  if (!source.obsidian) return null;
  try {
    const url = new URL(source.obsidian);
    if (url.searchParams.get("vault") !== vaultName) return null;
    return url.searchParams.get("file");
  } catch { return null; }
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** One line under each answer: what went in, what came out, what the compact format and retrieval saved. */
export function tokenLine(u: Usage): string {
  const parts = [`${fmt(u.usage.inputTokens)} in · ${fmt(u.usage.outputTokens)} out${u.usage.source === "estimate" ? " (estimated)" : ""}`];
  const { rawPrompt, compactPrompt, fullVault } = u.estimate;
  if (rawPrompt > 0 && u.mode === "compact") parts.push(`compact −${pct(rawPrompt - compactPrompt, rawPrompt)} vs. raw`);
  if (fullVault > 0) parts.push(`−${pct(fullVault - u.estimate.prompt, fullVault)} vs. whole collection`);
  if (u.usage.costUsd !== undefined) parts.push(`$${u.usage.costUsd.toFixed(4)}`);
  return `${parts.join(" · ")} · ${u.model}`;
}

function pct(part: number, whole: number): string {
  const v = (part / whole) * 100;
  return `${v >= 99.95 ? v.toFixed(2) : v.toFixed(1)} %`;
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export class BrainmeterClient {
  constructor(readonly baseUrl: string, private readonly fetchFn: FetchFn = (i, init) => fetch(i, init)) {}

  private url(path: string) { return this.baseUrl.replace(/\/+$/, "") + path; }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchFn(this.url(path), init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    return body as T;
  }

  health() { return this.json<{ ok: boolean; notes: number; embedder: string }>("/api/health"); }
  models() { return this.json<{ default: string; mode: "raw" | "compact"; models: Model[] }>("/api/models"); }
  settings() { return this.json<{ folders: { path: string; label: string }[] }>("/api/settings"); }

  /** Adds a folder (e.g. this vault) to the server's note folders, keeping the others. */
  async addFolder(path: string) {
    const s = await this.settings();
    if (s.folders.some((f) => f.path === path)) return { added: false };
    await this.json("/api/settings", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ folders: [...s.folders.map((f) => f.path), path] }),
    });
    return { added: true };
  }

  async *ask(history: ChatTurn[], opts: { mode?: "raw" | "compact"; model?: string; lang?: string } = {}, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    const res = await this.fetchFn(this.url("/api/chat"), {
      method: "POST", signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...opts, messages: history.map((m) => ({ role: m.role, content: m.content })) }),
    });
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}));
      throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    }
    yield* parseUIStream(res.body);
  }
}
