import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface LocaleInfo { lang: string; name: string; shipped: boolean; machineTranslated: boolean; missing: number }
interface LocaleData { lang: string; name: string; messages: Record<string, string>; missing: string[]; machineTranslated: string[] }

interface I18n {
  lang: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLang: (lang: string) => void;
  available: LocaleInfo[];
  missing: number;
  machineTranslated: boolean;
  translate: (model: string) => Promise<{ translated: number; rejected: string[] }>;
  ready: boolean;
}

const Ctx = createContext<I18n | null>(null);
const KEY = "brain.lang";

/** Languages written right to left (by base code: "ar", "ar-EG", "fa-IR" …). */
const RTL = new Set(["ar", "he", "iw", "fa", "ur", "ps", "sd", "ug", "yi", "dv", "ckb"]);
export const isRtl = (lang: string) => RTL.has(lang.toLowerCase().split("-")[0]!);

function initialLang(): string {
  try { const saved = localStorage.getItem(KEY); if (saved) return saved; } catch { /* storage blocked */ }
  return (navigator.language || "en").split("-")[0]!.toLowerCase();
}

/**
 * UI texts come from the server (/api/locales): shipped en/de/tr plus languages the
 * model translated once and stored locally. English fills every gap, so the UI never
 * shows raw keys.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState(initialLang);
  const [data, setData] = useState<LocaleData | null>(null);
  const [available, setAvailable] = useState<LocaleInfo[]>([]);

  const load = useCallback(async (l: string) => {
    const r = await fetch(`/api/locales/${encodeURIComponent(l)}`);
    if (!r.ok) throw new Error("unknown language");
    setData((await r.json()) as LocaleData);
    fetch("/api/locales").then((x) => x.json()).then(setAvailable).catch(() => {});
  }, []);

  useEffect(() => {
    load(lang).catch(() => load("en").catch(() => {}));
    document.documentElement.lang = lang;
  }, [lang, load]);

  // The layout uses logical CSS (ms-/pe-/text-end/border-s …), so dir alone mirrors it.
  // An RTL language turns RTL once most of its texts exist: English fallback texts in an
  // RTL layout would show their punctuation on the wrong side.
  useEffect(() => {
    const translated = data?.lang === lang && data.missing.length < Object.keys(data.messages).length / 2;
    document.documentElement.dir = isRtl(lang) && translated ? "rtl" : "ltr";
  }, [lang, data]);

  const setLang = useCallback((l: string) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ }
  }, []);

  const t = useCallback((key: string, vars?: Record<string, string | number>) => {
    let s = data?.messages[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }, [data]);

  const translate = useCallback(async (model: string) => {
    const r = await fetch(`/api/locales/${encodeURIComponent(lang)}/translate`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }),
    });
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? "translation failed");
    await load(lang);
    return body as { translated: number; rejected: string[] };
  }, [lang, load]);

  const value = useMemo<I18n>(() => ({
    lang, t, setLang, available, translate, ready: !!data,
    missing: data?.missing.length ?? 0,
    machineTranslated: (data?.machineTranslated.length ?? 0) > 0,
  }), [lang, t, setLang, available, translate, data]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}

/** Number formatting in the UI language. */
export function useFmt() {
  const { lang } = useI18n();
  return useCallback((n: number | null | undefined) => (n == null ? "–" : n.toLocaleString(lang)), [lang]);
}
