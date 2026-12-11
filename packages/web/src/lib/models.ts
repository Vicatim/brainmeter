import type { ModelInfo } from "@/lib/api";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Model names and "why unavailable" in the UI language (the server sends English). */
export function modelLabel(m: ModelInfo, t: T, reason = false): string {
  const name = m.id.split(":").slice(1).join(":");
  if (reason) {
    if (!m.reason) return "";
    if (/not running/i.test(m.reason)) return t("model.reasonOllamaDown");
    if (/not pulled/i.test(m.reason)) return t("model.reasonNotPulled", { model: name });
    if (/API_KEY/i.test(m.reason)) return t("model.reasonNoKey");
    if (/not on PATH/i.test(m.reason)) return t("model.reasonNoClaude");
    return m.reason;
  }
  if (m.provider === "claude-cli") return t("model.claudeCli", { model: name });
  if (m.provider === "anthropic") return t("model.api", { model: name });
  if (m.provider === "openai") return t("model.openai", { model: name });
  if (m.id.startsWith("fake:")) return m.label;
  return t("model.local", { model: name });
}
