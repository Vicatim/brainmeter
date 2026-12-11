import { useCallback, useEffect, useRef, useState } from "react";
import { FolderPlus, RefreshCw, Trash2, Eye, EyeOff, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { api, type ModelInfo, type Settings, type Status } from "@/lib/api";
import { useServerEvents, type ServerEvent } from "@/lib/events";
import { useI18n, useFmt } from "@/lib/i18n";
import { modelLabel } from "@/lib/models";

function NumberField({ id, label, hint, value, min, max, onChange }: { id: string; label: string; hint: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        {label}
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </label>
      <input id={id} type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-20 rounded-lg border bg-card px-2 text-end text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary/50" />
    </div>
  );
}

export function SettingsPage({ onSetup }: { onSetup?: () => void }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const tRef = useRef(t);
  tRef.current = t;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [newFolder, setNewFolder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, { done: number; total: number }>>({});

  const refresh = useCallback(() => {
    api.settings().then(setSettings).catch((e) => setError(e.message));
    api.status().then(setStatus).catch(() => {});
  }, []);
  useEffect(() => { refresh(); api.models().then((m) => setModels(m.models)).catch(() => {}); }, [refresh]);

  const [onEvent] = useState(() => (e: ServerEvent) => {
    const t = new Date().toLocaleTimeString();
    const tr = tRef.current;
    if (e.type === "index-progress") setProgress((p) => ({ ...p, [e.folder]: { done: e.done, total: e.total } }));
    if (e.type === "index-done" || e.type === "index-error") setProgress((p) => { const n = { ...p }; delete n[e.folder]; return n; });
    if (e.type === "index-start") setLog((l) => [`${t} ${tr("settings.logStart", { folder: e.folder })}`, ...l].slice(0, 8));
    if (e.type === "index-done") setLog((l) => [`${t} ${tr("settings.logDone", { folder: e.folder, added: e.result.added, removed: e.result.removed, errors: e.result.errors.length, ms: e.ms })}`, ...l].slice(0, 8));
    if (e.type === "index-error") setLog((l) => [`${t} ${e.folder}: ${e.error}`, ...l].slice(0, 8));
    if (e.type === "index-done" || e.type === "index-error" || e.type === "settings") refresh();
  });
  useServerEvents(onEvent);

  const save = async (patch: Parameters<typeof api.saveSettings>[0]) => {
    setBusy(true); setError(null);
    try { setSettings(await api.saveSettings(patch)); refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const addFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !newFolder.trim()) return;
    await save({ folders: [...settings.folders.map((f) => f.path), newFolder.trim()] });
    setNewFolder("");
  };

  if (!settings) return <div className="p-6 text-sm text-muted-foreground">{error ?? t("common.loading")}</div>;
  const last = status?.lastRun;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          <AlertTriangle className="size-4" /> {error}
        </div>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{t("settings.folders")}</CardTitle>
          <Button variant="outline" size="sm" disabled={busy || !settings.folders.length} onClick={() => { setBusy(true); api.reindex().catch((e) => setError(e.message)).finally(() => setBusy(false)); }}>
            {busy || status?.indexing.length ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("settings.reindex")}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {settings.folders.length === 0 && <p className="text-sm text-muted-foreground">{t("settings.noFolders")}</p>}
          <ul className="flex flex-col divide-y rounded-lg border" aria-label={t("settings.foldersList")}>
            {status?.folders.map((f) => (
              <li key={f.path} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    {f.label}
                    {f.vault && <Badge variant="outline">{t("settings.obsidianVault", { name: f.vault })}</Badge>}
                    {status.indexing.includes(f.label) && (
                      <Badge variant="secondary">
                        <Loader2 className="me-1 size-3 animate-spin" />
                        {t("settings.indexing")}{(progress[f.label] ?? status.progress?.[f.label]) ? ` ${fmt((progress[f.label] ?? status.progress![f.label])!.done)} / ${fmt((progress[f.label] ?? status.progress![f.label])!.total)}` : ""}
                      </Badge>
                    )}
                  </div>
                  <div className="truncate font-mono text-xs text-muted-foreground" title={f.path}>{f.path}</div>
                </div>
                <span className="text-xs tabular-nums text-muted-foreground">{t("common.notes", { count: fmt(f.notes) })}</span>
                <span title={f.watching ? t("settings.watching") : t("settings.notWatching")} className="text-muted-foreground">{f.watching ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</span>
                <Button variant="ghost" size="icon" aria-label={t("settings.remove", { name: f.label })} disabled={busy}
                  onClick={() => save({ folders: settings.folders.filter((x) => x.path !== f.path).map((x) => x.path) })}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          <form onSubmit={addFolder} className="flex gap-2">
            <input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="/path/to/notes" aria-label={t("settings.folderPath")}
              className="h-9 flex-1 rounded-lg border bg-card px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/50" />
            <Button type="submit" disabled={busy || !newFolder.trim()}><FolderPlus /> {t("settings.addFolder")}</Button>
          </form>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.watch} onChange={(e) => save({ watch: e.target.checked })} />
            {t("settings.watch")}
          </label>
          {last && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {last.error ? <AlertTriangle className="size-3.5 text-red-500" /> : <CheckCircle2 className="size-3.5 text-good" />}
              {t("settings.lastRun", { time: new Date(last.at).toLocaleString(), folder: last.folder, detail: last.error ?? t("settings.lastRunDetail", { files: last.result?.files ?? 0, added: last.result?.added ?? 0, errors: last.result?.errors.length ?? 0 }) })}
            </p>
          )}
          {last?.result?.errors.length ? (
            <details className="text-xs text-muted-foreground">
              <summary>{t("settings.failedFiles")}</summary>
              <ul className="mt-1 font-mono">{last.result.errors.map((e) => <li key={e.path}>{e.path}: {e.error}</li>)}</ul>
            </details>
          ) : null}
          {log.length > 0 && <ul className="font-mono text-xs text-muted-foreground" aria-label={t("settings.indexLog")}>{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("settings.answers")}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="default-model" className="text-sm">{t("settings.defaultModel")}<span className="block text-xs text-muted-foreground">{t("settings.defaultModelHint")}</span></label>
            <div className="w-72">
              <Select id="default-model" value={settings.defaultModel ?? ""} onChange={(e) => save({ defaultModel: e.target.value || null })}>
                <option value="">{t("settings.automatic")}</option>
                {models.map((m) => <option key={m.id} value={m.id} disabled={!m.available}>{modelLabel(m, t)}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm">{t("settings.defaultFormat")}<span className="block text-xs text-muted-foreground">{t("settings.defaultFormatHint")}</span></span>
            <Segmented label={t("settings.defaultFormat")} value={settings.mode} onChange={(mode) => save({ mode })}
              options={[{ value: "compact", label: t("chat.compact") }, { value: "raw", label: t("chat.raw") }]} />
          </div>
          <NumberField id="top-k" label={t("settings.topK")} hint={t("settings.topKHint")} value={settings.topK} min={1} max={20} onChange={(topK) => topK >= 1 && topK <= 20 && save({ topK })} />
          <NumberField id="top-notes" label={t("settings.topNotes")} hint={t("settings.topNotesHint")} value={settings.topNotes} min={1} max={20} onChange={(topNotes) => topNotes >= 1 && topNotes <= 20 && save({ topNotes })} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={settings.answerInUiLanguage} onChange={(e) => save({ answerInUiLanguage: e.target.checked })} />
            <span>{t("settings.answerInUiLanguage")}<span className="block text-xs text-muted-foreground">{t("settings.answerInUiLanguageHint")}</span></span>
          </label>
        </CardContent>
      </Card>

      {status && (
        <p className="text-xs text-muted-foreground">
          {t("settings.footer", { embedder: status.embedder, notes: fmt(status.stats.notes), sections: fmt(status.stats.chunks), tokens: fmt(status.stats.raw_tokens) })}
          {onSetup && <> · <button className="underline" onClick={onSetup}>{t("settings.setupAgain")}</button></>}
        </p>
      )}
    </div>
  );
}
