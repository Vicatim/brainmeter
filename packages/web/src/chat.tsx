import { useEffect, useMemo, useRef, useState } from "react";
import { AssistantRuntimeProvider, useAuiState } from "@assistant-ui/react";
import { useChatRuntime, AssistantChatTransport } from "@assistant-ui/react-ai-sdk";
import { Thread } from "@/components/thread";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, type ModelInfo, type UsageData } from "@/lib/api";
import { pct } from "@/lib/utils";
import { useI18n, useFmt } from "@/lib/i18n";
import { modelLabel } from "@/lib/models";
import { useIndexVersion } from "@/lib/events";

type Mode = "compact" | "raw";

/** Sums the usage parts of all answers in the thread. */
function SessionTotals() {
  const { t: tr } = useI18n();
  const fmt = useFmt();
  const messages = useAuiState((s: any) => s.thread.messages) as any[];
  const t = useMemo(() => {
    const acc = { answers: 0, input: 0, output: 0, raw: 0, compact: 0, cost: 0, hasCost: false };
    for (const m of messages ?? []) for (const p of m.content ?? []) {
      if (p.type === "data" && p.name === "usage") {
        const d = p.data as UsageData;
        acc.answers++; acc.input += d.usage.inputTokens; acc.output += d.usage.outputTokens;
        acc.raw += d.estimate.rawPrompt; acc.compact += d.estimate.compactPrompt;
        if (d.usage.costUsd != null) { acc.cost += d.usage.costUsd; acc.hasCost = true; }
      }
    }
    return acc;
  }, [messages]);
  return (
    <Card>
      <CardHeader><CardTitle>{tr("session.title")}</CardTitle></CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{tr("session.answers")}</dt><dd className="text-right tabular-nums">{t.answers}</dd>
          <dt className="text-muted-foreground">{tr("session.input")}</dt><dd className="text-right tabular-nums">{fmt(t.input)}</dd>
          <dt className="text-muted-foreground">{tr("session.output")}</dt><dd className="text-right tabular-nums">{fmt(t.output)}</dd>
          <dt className="text-muted-foreground" title={tr("session.costHint")}>{tr("session.cost")}</dt><dd className="text-right tabular-nums">{t.hasCost ? `$${t.cost.toFixed(4)}` : "–"}</dd>
          <dt className="text-muted-foreground">{tr("session.rawPrompts")}</dt><dd className="text-right tabular-nums">{fmt(t.raw)}</dd>
          <dt className="text-muted-foreground">{tr("session.compactPrompts")}</dt>
          <dd className="text-right tabular-nums">{fmt(t.compact)} <span className="text-good">{t.raw ? `−${pct(t.compact, t.raw)}` : ""}</span></dd>
        </dl>
        {!t.hasCost && <p className="mt-3 text-xs text-muted-foreground">{tr("session.costNote")}</p>}
      </CardContent>
    </Card>
  );
}

export function ChatPage({ model, setModel, suggestions }: { model: string; setModel: (m: string) => void; suggestions?: string[] }) {
  const { t, lang } = useI18n();
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [mode, setMode] = useState<Mode>("compact");
  const [error, setError] = useState<string | null>(null);
  const settings = useRef({ model, mode, lang });
  settings.current = { model, mode, lang };

  const version = useIndexVersion();
  const [notes, setNotes] = useState<number | null>(null);
  useEffect(() => {
    api.models().then((r) => {
      setModels(r.models);
      if (!(model && r.models.some((x) => x.id === model && x.available))) setModel(r.default);
      if (version === 0) setMode(r.mode);
      setError(null);
    }).catch((e) => setError((e as Error).message));
    api.stats().then((s) => setNotes(s.notes)).catch(() => {});
  }, [version]);

  const transport = useMemo(() => new AssistantChatTransport({ api: "/api/chat", body: () => ({ ...settings.current }) }), []);
  const runtime = useChatRuntime({ transport });
  const current = models.find((m) => m.id === model);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="grid h-full grid-cols-1 lg:grid-cols-[1fr_300px]">
        <div className="flex min-h-0 flex-col">
          <Thread suggestions={suggestions?.length ? suggestions : undefined} />
        </div>
        <aside className="hidden flex-col gap-4 overflow-y-auto border-l p-4 lg:flex">
          <Card>
            <CardHeader><CardTitle>{t("chat.model")}</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Select aria-label={t("chat.model")} value={model} onChange={(e) => setModel(e.target.value)}>
                {models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.available}>{modelLabel(m, t)}{m.available ? "" : ` – ${modelLabel(m, t, true)}`}</option>
                ))}
              </Select>
              {current && !current.available && <p className="text-xs text-red-600 dark:text-red-400">{modelLabel(current, t, true)}</p>}
              {error && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{error}</p>}
              {notes === 0 && <p className="text-xs text-red-600 dark:text-red-400"><a className="underline" href="#settings">{t("chat.noNotes")}</a></p>}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted-foreground">{t("chat.context")}</span>
                <Segmented label={t("chat.contextFormat")} value={mode} onChange={setMode}
                  options={[{ value: "compact", label: t("chat.compact") }, { value: "raw", label: t("chat.raw") }]} />
              </div>
            </CardContent>
          </Card>
          <SessionTotals />
        </aside>
      </div>
    </AssistantRuntimeProvider>
  );
}
