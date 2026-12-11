import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api, type NoteDetail, type NoteRow, type Stats, type Source } from "@/lib/api";
import { cn, pct } from "@/lib/utils";
import { useI18n, useFmt } from "@/lib/i18n";
import { useIndexVersion } from "@/lib/events";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-good">{hint}</div>}
    </Card>
  );
}

function QueryCompare() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ sources: Source[]; tokens: { raw: number; compact: number; fullVault: number } } | null>(null);
  const run = async (e: React.FormEvent) => { e.preventDefault(); if (q.trim()) setRes(await api.search(q)); };
  return (
    <Card>
      <CardHeader><CardTitle>{t("compare.promptTitle")}</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={run} className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("compare.promptPlaceholder")} aria-label={t("compare.questionLabel")}
            className="h-9 flex-1 rounded-lg border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-primary/50" />
          <Button type="submit"><Search /> {t("compare.measure")}</Button>
        </form>
        {res && (
          <div className="mt-4 grid gap-2">
            {[
              { label: t("compare.wholeVault"), v: res.tokens.fullVault },
              { label: t("compare.sectionsRaw"), v: res.tokens.raw },
              { label: t("compare.sectionsCompact"), v: res.tokens.compact },
            ].map((r) => (
              <div key={r.label} className="grid grid-cols-[180px_1fr_80px] items-center gap-3 text-sm">
                <span className="text-muted-foreground">{r.label}</span>
                <div className="h-2.5 rounded-full bg-muted">
                  <div className="h-2.5 rounded-full bg-primary" style={{ width: `${Math.max(1, (Math.log10(r.v + 1) / Math.log10(res.tokens.fullVault + 1)) * 100)}%` }} />
                </div>
                <span className="text-right tabular-nums">{fmt(r.v)}</span>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">{t("compare.logNote", { sections: pct(res.tokens.compact, res.tokens.raw), vault: pct(res.tokens.compact, res.tokens.fullVault) })}</p>
            <ul className="mt-1 text-xs text-muted-foreground">
              {res.sources.map((s) => <li key={s.id}>[{s.id}] {s.path}{s.heading ? ` › ${s.heading}` : ""} <span className="tabular-nums">({s.score})</span></li>)}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ComparePage() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [stats, setStats] = useState<Stats | null>(null);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [sel, setSel] = useState<NoteDetail | null>(null);
  const version = useIndexVersion();
  useEffect(() => {
    api.stats().then(setStats).catch(() => {});
    api.notes().then((n) => {
      setNotes(n);
      setSel((cur) => {
        const keep = cur && n.find((x) => x.path === cur.path);
        api.note((keep ?? n[0])?.id ?? -1).then(setSel).catch(() => setSel(null));
        return cur;
      });
    }).catch(() => {});
  }, [version]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4">
      {stats && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={t("compare.notesSections")} value={`${fmt(stats.notes)} / ${fmt(stats.chunks)}`} />
          <Stat label={t("compare.rawTokens")} value={fmt(stats.raw_tokens)} />
          <Stat label={t("compare.compactTokens")} value={fmt(stats.compact_tokens)} hint={`−${pct(stats.compact_tokens, stats.raw_tokens)}`} />
          <Stat label={t("compare.summaries")} value={fmt(stats.summary_tokens)} hint={`−${pct(stats.summary_tokens, stats.raw_tokens)}`} />
        </div>
      )}
      <QueryCompare />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card className="max-h-[70vh] overflow-y-auto">
          <CardHeader><CardTitle>{t("compare.notes")}</CardTitle></CardHeader>
          <ul className="px-2 pb-2">
            {notes.map((n) => (
              <li key={n.id}>
                <button onClick={() => api.note(n.id).then(setSel)}
                  className={cn("flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted", sel?.id === n.id && "bg-accent")}>
                  <span className="truncate">{n.title}</span>
                  <span className="shrink-0 text-xs text-good tabular-nums">−{pct(n.compact_tokens, n.raw_tokens)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {sel && (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{sel.title}</h2>
              <Badge variant="outline">{sel.path}</Badge>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {[
                { label: t("compare.rawMarkdown"), text: sel.raw, tokens: sel.raw_tokens },
                { label: t("compare.compactFormat"), text: sel.compact, tokens: sel.compact_tokens, saved: pct(sel.compact_tokens, sel.raw_tokens) },
              ].map((p) => (
                <Card key={p.label} className="min-w-0">
                  <CardHeader className="flex-row items-center justify-between">
                    <CardTitle>{p.label}</CardTitle>
                    <span className="flex gap-1.5">
                      <Badge variant="secondary">{t("common.tokens", { count: fmt(p.tokens) })}</Badge>
                      {"saved" in p && p.saved && <Badge variant="good">−{p.saved}</Badge>}
                    </span>
                  </CardHeader>
                  <CardContent>
                    <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{p.text}</pre>
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>{t("compare.summary")}</CardTitle>
                <Badge variant="secondary">{t("common.tokens", { count: fmt(sel.summary_tokens) })}</Badge>
              </CardHeader>
              <CardContent><pre className="whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">{sel.summary}</pre></CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
