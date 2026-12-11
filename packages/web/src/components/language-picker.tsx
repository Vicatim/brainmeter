import { useState } from "react";
import { Languages, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

const SHIPPED = [{ lang: "en", name: "English" }, { lang: "de", name: "Deutsch" }, { lang: "tr", name: "Türkçe" }];
const OTHER = "__other";

/** Native names: "Deutsch", "Türkçe", "español" … */
function nativeName(lang: string): string {
  try { return new Intl.DisplayNames([lang], { type: "language" }).of(lang) ?? lang; } catch { return lang; }
}

export function LanguagePicker() {
  const { lang, setLang, available, t } = useI18n();
  const langs = [...new Map([...SHIPPED, ...available.map((a) => ({ lang: a.lang, name: nativeName(a.lang) })), { lang, name: nativeName(lang) }].map((l) => [l.lang, l])).values()];
  return (
    <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <Languages className="size-4" aria-hidden />
      <span className="sr-only">{t("lang.label")}</span>
      <select aria-label={t("lang.label")} value={lang}
        onChange={(e) => {
          if (e.target.value !== OTHER) return setLang(e.target.value);
          const code = prompt(t("lang.otherPrompt"))?.trim().toLowerCase();
          if (code && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code)) setLang(code);
        }}
        className="h-8 rounded-md border bg-card px-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/50">
        {langs.map((l) => <option key={l.lang} value={l.lang}>{l.name}</option>)}
        <option value={OTHER}>{t("lang.other")}</option>
      </select>
    </label>
  );
}

/** Shown when the UI language has texts nobody translated yet: one click lets the model fill them in. */
export function TranslationBanner({ model }: { model?: string }) {
  const { missing, machineTranslated, translate, t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (lang === "en" || (!missing && !msg)) return machineTranslated ? (
    <div className="border-b bg-muted/40 px-4 py-1 text-center text-xs text-muted-foreground">{t("lang.machine")}</div>
  ) : null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 border-b bg-accent px-4 py-2 text-sm" role="status">
      {msg ?? t("lang.missing", { count: missing })}
      {missing > 0 && (
        <Button size="sm" disabled={busy} onClick={async () => {
          setBusy(true); setMsg(null);
          try { const r = await translate(model ?? ""); setMsg(t("lang.translated", { count: r.translated })); }
          catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
        }}>
          {busy ? <><Loader2 className="animate-spin" /> {t("lang.translating")}</> : t("lang.translate", { model: model?.split(":").slice(1).join(":") || "AI" })}
        </Button>
      )}
    </div>
  );
}
