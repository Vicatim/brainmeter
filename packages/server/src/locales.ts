import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Providers } from "./providers";

export type Messages = Record<string, string>;
export interface LocaleMeta { machineTranslated?: boolean; model?: string; date?: string; base?: string }
export interface LocaleFile { _meta?: LocaleMeta; messages: Messages }
export interface LocaleInfo { lang: string; name: string; shipped: boolean; machineTranslated: boolean; missing: number }

const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
export const isLang = (s: string) => LANG.test(s);

/** English name of a language code ("de" → "German"). */
export function languageName(lang: string, inLang = "en"): string {
  try { return new Intl.DisplayNames([inLang], { type: "language" }).of(lang) ?? lang; } catch { return lang; }
}

const PLACEHOLDER = /\{[a-zA-Z0-9_]+\}/g;
const placeholders = (s: string) => (s.match(PLACEHOLDER) ?? []).sort().join(",");

/**
 * UI translations. Shipped languages live in `shippedDir` (in the repo, read-only);
 * languages or keys the model translated live in `localDir` (user data, never committed).
 * English is the base: every other language falls back to it key by key.
 */
export class Locales {
  constructor(readonly shippedDir: string, readonly localDir: string | null) {}

  private read(dir: string | null, lang: string): LocaleFile | null {
    if (!dir) return null;
    const p = join(dir, `${lang}.json`);
    if (!existsSync(p)) return null;
    const raw = JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
    const { _meta, ...messages } = raw;
    return { _meta: _meta as LocaleMeta | undefined, messages: messages as Messages };
  }

  base(): Messages {
    const en = this.read(this.shippedDir, "en");
    if (!en) throw new Error(`base locale missing: ${join(this.shippedDir, "en.json")}`);
    return en.messages;
  }

  /** Shipped messages plus locally translated ones (local wins only for keys the shipped file lacks). */
  get(lang: string): { messages: Messages; missing: string[]; machineTranslated: string[]; meta: LocaleMeta | null } {
    if (!isLang(lang)) throw new Error(`invalid language code: ${lang}`);
    const base = this.base();
    const shipped = lang === "en" ? null : this.read(this.shippedDir, lang);
    const local = lang === "en" ? null : this.read(this.localDir, lang);
    const messages: Messages = {};
    const missing: string[] = [];
    const machineTranslated: string[] = [];
    for (const key of Object.keys(base)) {
      if (lang === "en") { messages[key] = base[key]!; continue; }
      if (shipped?.messages[key]) messages[key] = shipped.messages[key]!;
      else if (local?.messages[key]) { messages[key] = local.messages[key]!; machineTranslated.push(key); }
      else { messages[key] = base[key]!; missing.push(key); }
    }
    return { messages, missing, machineTranslated, meta: local?._meta ?? null };
  }

  list(): LocaleInfo[] {
    const langs = new Set<string>();
    for (const dir of [this.shippedDir, this.localDir]) {
      if (!dir || !existsSync(dir)) continue;
      for (const f of readdirSync(dir)) if (f.endsWith(".json") && isLang(f.slice(0, -5))) langs.add(f.slice(0, -5));
    }
    return [...langs].sort().map((lang) => {
      const g = this.get(lang);
      return {
        lang, name: languageName(lang), shipped: existsSync(join(this.shippedDir, `${lang}.json`)),
        machineTranslated: g.machineTranslated.length > 0, missing: g.missing.length,
      };
    });
  }

  /**
   * Translates the missing keys of a language with a model, once, and stores them
   * in the local folder marked as machine-translated. Values whose placeholders
   * do not survive stay English.
   */
  async translateMissing(lang: string, providers: Providers, modelId: string, opts: { batch?: number; signal?: AbortSignal } = {}) {
    if (!this.localDir) throw new Error("no local folder for translations");
    const { missing } = this.get(lang);
    if (!missing.length) return { lang, translated: 0, rejected: [] as string[] };
    const base = this.base();
    const target = languageName(lang);
    const local = this.read(this.localDir, lang) ?? { messages: {} };
    const rejected: string[] = [];
    const batch = opts.batch ?? 40;
    for (let i = 0; i < missing.length; i += batch) {
      const keys = missing.slice(i, i + batch);
      const source = Object.fromEntries(keys.map((k) => [k, base[k]!]));
      const system = `You translate user interface texts of a note-taking app from English to ${target} (${lang}).
Return only a JSON object with exactly the same keys. Keep placeholders like {count} unchanged. Keep it short, like UI text. Keep product and model names (Claude Code, Ollama, Markdown, TOON) as they are.`;
      const run = providers.stream(modelId, system, [{ role: "user", content: JSON.stringify(source, null, 2) }], opts.signal);
      let text = "";
      for await (const d of run.textStream) text += d;
      const parsed = parseJsonObject(text);
      for (const k of keys) {
        const v = parsed?.[k];
        if (typeof v === "string" && v.trim() && placeholders(v) === placeholders(base[k]!)) local.messages[k] = v.trim();
        else rejected.push(k);
      }
    }
    mkdirSync(this.localDir, { recursive: true });
    const meta: LocaleMeta = { machineTranslated: true, model: modelId, date: new Date().toISOString(), base: "en" };
    writeFileSync(join(this.localDir, `${lang}.json`), JSON.stringify({ _meta: meta, ...sortKeys(local.messages) }, null, 2) + "\n");
    return { lang, translated: missing.length - rejected.length, rejected };
  }
}

/** Finds the JSON object in a model answer (tolerates code fences and text around it). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/g, "");
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

const sortKeys = (m: Messages) => Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)));
