import { streamText, type LanguageModel } from "ai";
import { createOllama } from "ollama-ai-provider-v2";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { countTokens } from "@brainmeter/converter";
import { streamClaudeCli } from "./claude-cli";
import type { Config } from "./config";

export interface ChatMessage { role: "user" | "assistant"; content: string }
export interface Usage { inputTokens: number; outputTokens: number; source: "model" | "estimate"; costUsd?: number }
export interface StreamResult { textStream: AsyncIterable<string>; usage: Promise<Usage | null> }
export interface ModelInfo { id: string; provider: "ollama" | "anthropic" | "openai" | "claude-cli"; label: string; available: boolean; reason?: string }

export interface Providers {
  list(): Promise<ModelInfo[]>;
  stream(modelId: string, system: string, messages: ChatMessage[], signal?: AbortSignal): StreamResult;
}

export function createProviders(cfg: Config): Providers {
  const ollama = createOllama({ baseURL: cfg.ollamaUrl.replace(/\/$/, "") + "/api" });
  const anthropic = cfg.anthropicKey ? createAnthropic({ apiKey: cfg.anthropicKey }) : null;
  const openai = cfg.openaiBaseUrl ? createOpenAICompatible({ name: "openai", baseURL: cfg.openaiBaseUrl, apiKey: cfg.openaiKey }) : null;

  // Thinking-only models (e.g. qwen3:4b) leak their reasoning into the answer with think=false.
  // With think=true Ollama separates it, and the AI SDK keeps it out of textStream.
  const thinking = new Map<string, Promise<boolean>>();
  const canThink = (name: string) => {
    if (!thinking.has(name)) {
      thinking.set(name, fetch(cfg.ollamaUrl.replace(/\/$/, "") + "/api/show", { method: "POST", body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(2000) })
        .then((r) => r.json() as Promise<{ capabilities?: string[] }>)
        .then((d) => !!d.capabilities?.includes("thinking"))
        .catch(() => false));
    }
    return thinking.get(name)!;
  };

  function sdkModel(id: string): LanguageModel {
    const [provider, ...rest] = id.split(":");
    const name = rest.join(":");
    if (provider === "ollama") return ollama(name);
    if (provider === "anthropic" && anthropic) return anthropic(name);
    if (provider === "openai" && openai) return openai(name);
    throw new Error(`model not available: ${id}`);
  }

  return {
    async list() {
      const models: ModelInfo[] = [];
      try {
        const r = await fetch(cfg.ollamaUrl.replace(/\/$/, "") + "/api/tags", { signal: AbortSignal.timeout(1500) });
        const tags = ((await r.json()) as { models: { name: string }[] }).models.map((m) => m.name).filter((n) => !/embed/.test(n));
        for (const t of tags) models.push({ id: `ollama:${t}`, provider: "ollama", label: `${t} (local)`, available: true });
        if (!tags.length) models.push({ id: `ollama:${cfg.ollamaModel}`, provider: "ollama", label: `${cfg.ollamaModel} (local)`, available: false, reason: "model not pulled" });
      } catch {
        models.push({ id: `ollama:${cfg.ollamaModel}`, provider: "ollama", label: `${cfg.ollamaModel} (local)`, available: false, reason: "Ollama not running" });
      }
      models.push({ id: `anthropic:${cfg.anthropicModel}`, provider: "anthropic", label: `${cfg.anthropicModel} (API)`, available: !!anthropic, reason: anthropic ? undefined : "ANTHROPIC_API_KEY not set" });
      if (openai) models.push({ id: `openai:${cfg.openaiModel}`, provider: "openai", label: `${cfg.openaiModel} (OpenAI-compatible)`, available: true });
      if (cfg.claudeCli) models.push({ id: `claude-cli:${cfg.claudeCliModel}`, provider: "claude-cli", label: `Claude Code (your subscription, ${cfg.claudeCliModel})`, available: !!Bun.which(cfg.claudeBin), reason: Bun.which(cfg.claudeBin) ? undefined : "claude not on PATH" });
      if (cfg.fakeModel) models.unshift({ id: "fake:echo", provider: "ollama", label: "Echo (test model)", available: true });
      return [...models.filter((m) => m.available), ...models.filter((m) => !m.available)]; // unavailable last
    },

    stream(modelId, system, messages, signal) {
      if (cfg.fakeModel && modelId === "fake:echo") {
        const answer = fakeAnswer(system, messages);
        async function* gen() { for (const w of answer.split(/(?<= )/)) yield w; }
        return { textStream: gen(), usage: Promise.resolve({ inputTokens: countTokens(system), outputTokens: countTokens(answer), source: "estimate" as const }) };
      }
      if (modelId.startsWith("claude-cli:")) {
        if (!cfg.claudeCli) throw new Error("claude -p adapter is disabled (CLAUDE_CLI_ENABLED=0)");
        return streamClaudeCli(cfg.claudeBin, modelId.slice("claude-cli:".length), system, messages, signal);
      }
      const model = sdkModel(modelId);
      const think = modelId.startsWith("ollama:") ? canThink(modelId.slice(7)) : Promise.resolve(false);
      const resultP = think.then((t) => streamText({ model, system, messages, abortSignal: signal, providerOptions: { ollama: { think: t } } }));
      async function* text() { yield* (await resultP).textStream; }
      const result = { textStream: text(), totalUsage: resultP.then((r) => r.totalUsage) };
      const usage = Promise.resolve(result.totalUsage).then(
        (u: any): Usage | null => {
          if (u?.inputTokens == null) return null;
          const price = cfg.prices[modelId];
          const costUsd = price ? (u.inputTokens * price.input + (u.outputTokens ?? 0) * price.output) / 1e6 : undefined;
          return { inputTokens: u.inputTokens, outputTokens: u.outputTokens ?? 0, source: "model", costUsd };
        },
        () => null,
      );
      return { textStream: result.textStream, usage };
    },
  };
}

/** Fallback when the model reports no usage. */
export function estimateUsage(prompt: string, answer: string): Usage {
  return { inputTokens: countTokens(prompt), outputTokens: countTokens(answer), source: "estimate" };
}

/** Default: Anthropic API if a key is set, else Claude Code (subscription), else the first local model. */
export function pickDefault(models: ModelInfo[]): string | undefined {
  const ok = models.filter((m) => m.available);
  return (ok.find((m) => m.provider === "anthropic") ?? ok.find((m) => m.provider === "claude-cli") ?? ok[0])?.id;
}

/** Test model (BRAIN_FAKE_MODEL=1): fixed chat answer, plus valid JSON for the inbox and for UI translations. */
function fakeAnswer(system: string, messages: ChatMessage[]): string {
  if (system.includes("file new information")) {
    const folder = system.match(/^- (.+)$/m)?.[1] ?? "";
    return JSON.stringify({ folder, title: "Test note", tags: ["test"], summary: "A test summary." });
  }
  if (system.includes("translate user interface texts")) {
    const lang = system.match(/\(([a-z-]+)\)\./)?.[1] ?? "xx";
    const src = JSON.parse(messages[0]?.content ?? "{}") as Record<string, string>;
    return JSON.stringify(Object.fromEntries(Object.entries(src).map(([k, v]) => [k, `[${lang}] ${v}`])));
  }
  // shows which answer-language rule the model got, so end-to-end tests can check it
  const always = system.match(/Always answer in ([^,]+),/)?.[1];
  const fallback = system.match(/no clear language[^)]*\), answer in ([^.]+)\./)?.[1];
  const rule = always ? `always ${always}` : fallback ? `question, else ${fallback}` : null;
  return `This is a test answer based on your notes [1].${rule ? ` (language: ${rule})` : ""}`;
}
