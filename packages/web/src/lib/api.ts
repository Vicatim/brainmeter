export interface ModelInfo { id: string; provider: string; label: string; available: boolean; reason?: string }
export interface NoteRow { id: number; path: string; title: string; summary: string; raw_tokens: number; compact_tokens: number; summary_tokens: number }
export interface NoteDetail extends NoteRow { raw: string; compact: string }
export interface Stats { notes: number; chunks: number; raw_tokens: number; compact_tokens: number; summary_tokens: number }
export interface Source { id: string; noteId: number; path: string; title: string; heading: string; score: number; obsidian?: string }
export interface UsageData {
  model: string;
  mode: "raw" | "compact";
  usage: { inputTokens: number; outputTokens: number; source: "model" | "estimate"; costUsd?: number };
  estimate: { prompt: number; rawPrompt: number; compactPrompt: number; fullVault: number };
}

export interface Folder { path: string; label: string }
export interface Settings { folders: Folder[]; topK: number; topNotes: number; mode: "raw" | "compact"; defaultModel: string | null; watch: boolean; setupDone: boolean; answerInUiLanguage: boolean }
export interface IndexResult { files: number; added: number; removed: number; errors: { path: string; error: string }[] }
export interface Status {
  embedder: string;
  indexing: string[];
  progress?: Record<string, { done: number; total: number }>;
  lastRun: { at: string; folder: string; result?: IndexResult; error?: string } | null;
  folders: (Folder & { notes: number; watching: boolean; vault: string | null })[];
  stats: Stats;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(path, init); } catch { throw new Error("Server not reachable. Is it running (bun run start)?"); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `${path}: HTTP ${r.status}`);
  return body as T;
}
const get = <T,>(path: string) => request<T>(path);

export const api = {
  models: () => get<{ default: string; mode: "raw" | "compact"; models: ModelInfo[] }>("/api/models"),
  settings: () => get<Settings>("/api/settings"),
  saveSettings: (patch: Partial<Omit<Settings, "folders">> & { folders?: string[] }) =>
    request<Settings>("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }),
  status: () => get<Status>("/api/status"),
  reindex: () => request<Record<string, IndexResult | null>>("/api/index", { method: "POST" }),
  stats: () => get<Stats>("/api/stats"),
  notes: () => get<NoteRow[]>("/api/notes"),
  note: (id: number) => get<NoteDetail>(`/api/notes/${id}`),
  search: (q: string) => get<{ sources: Source[]; tokens: { raw: number; compact: number; fullVault: number } }>(`/api/search?q=${encodeURIComponent(q)}`),
};
