import { fileURLToPath } from "node:url";

export interface Config {
  port: number;
  /** Interface to listen on. Default 127.0.0.1 (this computer only); HOST=0.0.0.0 opens it to the network. */
  host: string;
  dbPath: string;
  /** NOTES_DIR, comma separated: seeds the folder list on first start. */
  notesDirs: string[];
  ollamaUrl: string;
  ollamaModel: string;
  embedModel: string;
  anthropicKey?: string;
  anthropicModel: string;
  openaiBaseUrl?: string;
  openaiKey?: string;
  openaiModel: string;
  claudeCli: boolean;
  claudeBin: string;
  claudeCliModel: string;
  /** Optional USD per million tokens, per model id. Nothing is built in; set MODEL_PRICES yourself. */
  prices: Record<string, { input: number; output: number }>;
  /** Test-only model that streams a fixed answer (for end-to-end tests). */
  fakeModel: boolean;
}

export function loadConfig(input: Record<string, string | undefined> = process.env): Config {
  const env = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== "")) as Record<string, string | undefined>;
  let prices = {};
  try { prices = env.MODEL_PRICES ? JSON.parse(env.MODEL_PRICES) : {}; } catch { /* ignore */ }
  return {
    port: Number(env.PORT ?? 8787),
    host: env.HOST ?? "127.0.0.1",
    // default: <repo>/data/brain.sqlite, independent of the working directory (the MCP server starts elsewhere)
    dbPath: env.BRAIN_DB ?? fileURLToPath(new URL("../../../data/brain.sqlite", import.meta.url)),
    notesDirs: (env.NOTES_DIR ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    ollamaUrl: env.OLLAMA_BASE_URL ?? "http://localhost:11434",
    ollamaModel: env.OLLAMA_MODEL ?? "qwen3:4b",
    embedModel: env.EMBED_MODEL ?? "nomic-embed-text",
    anthropicKey: env.ANTHROPIC_API_KEY || undefined,
    anthropicModel: env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
    openaiBaseUrl: env.OPENAI_BASE_URL || undefined,
    openaiKey: env.OPENAI_API_KEY || undefined,
    openaiModel: env.OPENAI_MODEL ?? "gpt-4o-mini",
    claudeCli: env.CLAUDE_CLI_ENABLED !== "0",
    claudeBin: env.CLAUDE_BIN ?? "claude",
    claudeCliModel: env.CLAUDE_CLI_MODEL ?? "sonnet",
    prices,
    fakeModel: env.BRAIN_FAKE_MODEL === "1",
  };
}
