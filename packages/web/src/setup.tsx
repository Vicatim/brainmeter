import { useEffect, useState } from "react";
import { Brain, CheckCircle2, AlertTriangle, Loader2, FolderPlus, PlugZap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { api, type ModelInfo, type Status } from "@/lib/api";
import { useI18n, useFmt } from "@/lib/i18n";
import { useServerEvents, type ServerEvent } from "@/lib/events";
import { modelLabel } from "@/lib/models";
import { LanguagePicker } from "@/components/language-picker";

const TOTAL = 4;

/**
 * First start: notes folder → model + connection test → first index with progress →
 * three questions taken from the user's own notes.
 */
export function SetupWizard({ onDone }: { onDone: (r: { model: string; suggestions: string[] }) => void }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState("");
  const [examples, setExamples] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [model, setModel] = useState("");
  const [test, setTest] = useState<{ ok: boolean; ms: number; error?: string } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const refresh = () => api.status().then(setStatus).catch(() => {});
  useEffect(() => {
    refresh();
    fetch("/api/setup").then((r) => r.json()).then((s) => setExamples(s.examplesDir)).catch(() => {});
    api.models().then((m) => { setModels(m.models); setModel(m.default); }).catch((e) => setError((e as Error).message));
  }, []);

  const [onEvent] = useState(() => (e: ServerEvent) => {
    if (e.type === "index-progress") setProgress({ done: e.done, total: e.total });
    if (e.type === "index-done" || e.type === "index-error" || e.type === "settings") refresh();
    if (e.type === "index-error") setError(e.error);
  });
  useServerEvents(onEvent);

  const addFolder = async (p: string) => {
    setBusy(true); setError(null);
    try {
      const s = await api.settings();
      await api.saveSettings({ folders: [...s.folders.map((f) => f.path), p] });
      setPath("");
      await refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const runTest = async () => {
    setBusy(true); setTest(null);
    try {
      const r = await fetch("/api/models/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }) });
      setTest(await r.json());
    } catch (e) { setTest({ ok: false, ms: 0, error: (e as Error).message }); } finally { setBusy(false); }
  };

  const indexing = (status?.indexing.length ?? 0) > 0;
  useEffect(() => {
    if (step !== 4 || indexing) return;
    fetch("/api/setup/suggestions").then((r) => r.json()).then((rows: { title: string }[]) => setSuggestions(rows.map((r) => t("setup.suggestion", { title: r.title })))).catch(() => {});
  }, [step, indexing, t]);

  const finish = async (skip = false) => {
    await api.saveSettings({ setupDone: true, ...(skip ? {} : { defaultModel: model || null }) }).catch(() => {});
    onDone({ model, suggestions });
  };

  const folders = status?.folders ?? [];
  const canNext = step === 1 ? folders.length > 0 : step === 2 ? !!model : step === 3 ? !indexing && (status?.stats.notes ?? 0) > 0 : true;

  return (
    <div className="flex min-h-full items-start justify-center p-4 sm:p-10">
      <Card className="w-full max-w-xl">
        <CardContent className="flex flex-col gap-5 p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-lg font-semibold"><Brain className="size-6 text-primary" /> {t("setup.title")}</div>
            <LanguagePicker />
          </div>
          <p className="text-sm text-muted-foreground">{t("setup.intro")}</p>
          <div className="flex items-center gap-2" aria-label={t("setup.step", { n: step, total: TOTAL })}>
            {Array.from({ length: TOTAL }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-primary" : "bg-muted"}`} />)}
          </div>
          <span className="text-xs text-muted-foreground">{t("setup.step", { n: step, total: TOTAL })}</span>

          {step === 1 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-semibold">{t("setup.folderTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("setup.folderText")}</p>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (path.trim()) addFolder(path.trim()); }}>
                <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/path/to/notes" aria-label={t("settings.folderPath")}
                  className="h-9 flex-1 rounded-lg border bg-card px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/50" />
                <Button type="submit" disabled={busy || !path.trim()}><FolderPlus /> {t("settings.addFolder")}</Button>
              </form>
              {examples && <Button variant="outline" size="sm" className="self-start" disabled={busy} onClick={() => addFolder(examples)}>{t("setup.useExamples")}</Button>}
              {folders.map((f) => <p key={f.path} className="flex items-center gap-2 text-sm text-good"><CheckCircle2 className="size-4" />{t("setup.folderAdded", { label: f.label })}</p>)}
            </section>
          )}

          {step === 2 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-semibold">{t("setup.modelTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("setup.modelText")}</p>
              <Select aria-label={t("chat.model")} value={model} onChange={(e) => { setModel(e.target.value); setTest(null); }}>
                {models.map((m) => <option key={m.id} value={m.id} disabled={!m.available}>{modelLabel(m, t)}{m.available ? "" : ` – ${modelLabel(m, t, true)}`}</option>)}
              </Select>
              <Button variant="outline" size="sm" className="self-start" onClick={runTest} disabled={busy || !model}>
                {busy ? <Loader2 className="animate-spin" /> : <PlugZap />} {busy ? t("setup.testing") : t("setup.test")}
              </Button>
              {test && (test.ok
                ? <p className="flex items-center gap-2 text-sm text-good" role="status"><CheckCircle2 className="size-4" />{t("setup.testOk", { ms: fmt(test.ms) })}</p>
                : <p className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400" role="alert"><AlertTriangle className="size-4" />{t("setup.testFail", { error: test.error ?? "" })}</p>)}
            </section>
          )}

          {step === 3 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-semibold">{t("setup.indexTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("setup.indexText")}</p>
              {indexing ? (
                <div className="flex flex-col gap-1.5">
                  <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary transition-all" style={{ width: `${progress ? (progress.done / Math.max(1, progress.total)) * 100 : 5}%` }} /></div>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />{progress ? `${fmt(progress.done)} / ${fmt(progress.total)}` : t("common.loading")}</span>
                </div>
              ) : (
                <p className="flex items-center gap-2 text-sm text-good" role="status"><CheckCircle2 className="size-4" />{t("setup.indexDone", { notes: fmt(status?.stats.notes ?? 0), sections: fmt(status?.stats.chunks ?? 0) })}</p>
              )}
            </section>
          )}

          {step === 4 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-semibold">{t("setup.askTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("setup.askText")}</p>
              <ul className="flex flex-col gap-2">{suggestions.map((s) => <li key={s} className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{s}</li>)}</ul>
            </section>
          )}

          {error && <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400"><AlertTriangle className="size-4" />{error}</p>}

          <div className="flex items-center justify-between gap-2 border-t pt-4">
            <Button variant="ghost" size="sm" onClick={() => finish(true)}>{t("setup.skip")}</Button>
            <div className="flex gap-2">
              {step > 1 && <Button variant="outline" onClick={() => setStep(step - 1)}>{t("common.back")}</Button>}
              {step < TOTAL
                ? <Button onClick={() => { setError(null); setStep(step + 1); }} disabled={!canNext}>{t("common.next")}</Button>
                : <Button onClick={() => finish()}>{t("setup.start")}</Button>}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
