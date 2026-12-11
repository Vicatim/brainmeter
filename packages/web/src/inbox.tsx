import { useEffect, useState } from "react";
import { Loader2, Sparkles, Save, CheckCircle2, AlertTriangle, FileUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { useI18n } from "@/lib/i18n";

type Source = "text" | "file" | "link";
interface Proposal { folder: string; title: string; tags: string[]; summary: string; filename: string }

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `HTTP ${r.status}`);
  return j as T;
}

const inputCls = "h-9 w-full rounded-lg border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-primary/50";

/**
 * New information → model proposes folder, title, tags, summary → the user edits
 * and sees the exact file → only "Save" writes it, as a new file.
 */
export function InboxPage({ model }: { model?: string }) {
  const { t, lang } = useI18n();
  const [source, setSource] = useState<Source>("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [origin, setOrigin] = useState("text");
  const [p, setP] = useState<Proposal | null>(null);
  const [preview, setPreview] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => { fetch("/api/inbox/folders").then((r) => r.json()).then(setFolders).catch(() => {}); }, []);

  // live preview of the exact file that will be written
  useEffect(() => {
    if (!p) return;
    const h = setTimeout(() => {
      post<{ markdown: string }>("/api/inbox/preview", { ...p, body, source: origin }).then((r) => setPreview(r.markdown)).catch(() => {});
    }, 200);
    return () => clearTimeout(h);
  }, [p, body, origin]);

  const analyze = async () => {
    setBusy(true); setError(null); setSaved(null);
    try {
      const input = source === "text" ? { text } : source === "link" ? { url } : file ? { file: { name: file.name, base64: await toBase64(file) } } : {};
      const ex = await post<{ text: string; title: string; source: string }>("/api/inbox/extract", input);
      setBody(ex.text); setOrigin(ex.source);
      setP(await post<Proposal>("/api/inbox/propose", { text: ex.text, title: ex.title, model, lang }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!p) return;
    setBusy(true); setError(null);
    try {
      const r = await post<{ relative: string }>("/api/inbox/save", { ...p, body, source: origin, confirm: true });
      setSaved(r.relative);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const reset = () => { setP(null); setPreview(""); setBody(""); setText(""); setUrl(""); setFile(null); setSaved(null); setError(null); };
  const canAnalyze = source === "text" ? !!text.trim() : source === "link" ? !!url.trim() : !!file;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("inbox.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("inbox.text")}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Segmented label={t("inbox.title")} value={source} onChange={setSource}
            options={[{ value: "text", label: t("inbox.tabText") }, { value: "file", label: t("inbox.tabFile") }, { value: "link", label: t("inbox.tabLink") }]} />
          {source === "text" && (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={t("inbox.textPlaceholder")} aria-label={t("inbox.tabText")}
              className="w-full rounded-lg border bg-card p-3 text-sm outline-none focus:ring-2 focus:ring-primary/50" />
          )}
          {source === "file" && (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-muted/40 p-4 text-sm">
              <FileUp className="size-5 text-muted-foreground" />
              <span>{file ? file.name : ".md · .txt · .pdf"}</span>
              <input type="file" accept=".md,.markdown,.txt,.pdf" className="sr-only" aria-label={t("inbox.tabFile")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}
          {source === "link" && (
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("inbox.linkPlaceholder")} aria-label={t("inbox.tabLink")} className={inputCls} />
          )}
          <div className="flex items-center gap-3">
            <Button onClick={analyze} disabled={busy || !canAnalyze}>
              {busy && !p ? <Loader2 className="animate-spin" /> : <Sparkles />} {busy && !p ? t("inbox.analyzing") : t("inbox.analyze")}
            </Button>
            <span className="text-xs text-muted-foreground">{t("inbox.neverOverwrite")}</span>
          </div>
          {error && <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400"><AlertTriangle className="size-4" />{error}</p>}
        </CardContent>
      </Card>

      {p && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>{t("inbox.proposal")}</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1">{t("inbox.folder")}
                <Select value={p.folder} onChange={(e) => setP({ ...p, folder: e.target.value })} aria-label={t("inbox.folder")}>
                  {[...new Set([p.folder, ...folders])].map((f) => <option key={f} value={f}>{f}</option>)}
                </Select>
              </label>
              <label className="flex flex-col gap-1">{t("inbox.noteTitle")}
                <input className={inputCls} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">{t("inbox.filename")}
                <input className={`${inputCls} font-mono`} value={p.filename} onChange={(e) => setP({ ...p, filename: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">{t("inbox.tags")}
                <input className={inputCls} value={p.tags.join(", ")} onChange={(e) => setP({ ...p, tags: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
              </label>
              <label className="flex flex-col gap-1">{t("inbox.summary")}
                <textarea rows={2} className="rounded-lg border bg-card p-2 text-sm outline-none focus:ring-2 focus:ring-primary/50" value={p.summary} onChange={(e) => setP({ ...p, summary: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">{t("inbox.body")}
                <textarea rows={8} className="rounded-lg border bg-card p-2 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/50" value={body} onChange={(e) => setBody(e.target.value)} />
              </label>
            </CardContent>
          </Card>
          <Card className="flex flex-col">
            <CardHeader>
              <CardTitle>{t("inbox.preview")}</CardTitle>
              <span className="font-mono text-xs text-muted-foreground">{p.folder}/{p.filename}</span>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              <pre data-testid="inbox-preview" className="max-h-[50vh] flex-1 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-xs">{preview}</pre>
              {saved ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm text-good" role="status"><CheckCircle2 className="size-4" />{t("inbox.saved", { path: saved })}</p>
                  <Button variant="outline" onClick={reset}>{t("inbox.another")}</Button>
                </div>
              ) : (
                <Button onClick={save} disabled={busy || !p.filename.endsWith(".md")}>
                  {busy ? <Loader2 className="animate-spin" /> : <Save />} {t("inbox.confirm")}
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function toBase64(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}
