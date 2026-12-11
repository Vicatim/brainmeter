import type { ChatMessage, StreamResult, Usage } from "./providers";

/**
 * Uses the user's installed Claude Code (`claude -p`) as a model.
 * The app never logs in to Claude itself; it only runs the local CLI,
 * without tools, MCP servers or session files.
 */
export function claudeCliArgs(model: string, system: string): string[] {
  return [
    "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--model", model, "--system-prompt", system,
    "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
  ];
}

/** Flattens a chat history into one prompt (claude -p takes a single prompt). */
export function flatten(messages: ChatMessage[]): string {
  if (messages.length === 1) return messages[0]!.content;
  return messages.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n\n");
}

/** Parses claude's stream-json lines into text deltas and the final usage. */
export function parseLine(line: string): { text?: string; usage?: Usage; error?: string } {
  let ev: any;
  try { ev = JSON.parse(line); } catch { return {}; }
  if (ev.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "text_delta") return { text: ev.event.delta.text };
  if (ev.type === "result") {
    const u = ev.usage ?? {};
    const input = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    return {
      usage: { inputTokens: input, outputTokens: u.output_tokens ?? 0, source: "model", costUsd: typeof ev.total_cost_usd === "number" ? ev.total_cost_usd : undefined },
      error: ev.is_error ? String(ev.result ?? "claude error") : undefined,
    };
  }
  return {};
}

export function streamClaudeCli(bin: string, model: string, system: string, messages: ChatMessage[], signal?: AbortSignal): StreamResult {
  const proc = Bun.spawn([bin, ...claudeCliArgs(model, system)], { stdin: "pipe", stdout: "pipe", stderr: "pipe", signal });
  proc.stdin.write(flatten(messages));
  proc.stdin.end();
  let resolveUsage!: (u: Usage | null) => void;
  const usage = new Promise<Usage | null>((r) => (resolveUsage = r));
  async function* textStream() {
    const decoder = new TextDecoder();
    let buf = "";
    let got: Usage | null = null;
    let error: string | undefined;
    try {
      for await (const part of proc.stdout as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(part, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          const p = parseLine(line);
          if (p.text) yield p.text;
          if (p.usage) got = p.usage;
          if (p.error) error = p.error;
        }
      }
      const code = await proc.exited;
      if (error || (code !== 0 && !got)) throw new Error(error ?? `claude exited with ${code}: ${(await new Response(proc.stderr).text()).slice(0, 300)}`);
    } finally {
      resolveUsage(got);
    }
  }
  return { textStream: textStream(), usage };
}
