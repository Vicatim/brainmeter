import { ThreadPrimitive, ComposerPrimitive, MessagePrimitive, ActionBarPrimitive, ErrorPrimitive, useAuiState } from "@assistant-ui/react";
import { MarkdownTextPrimitive } from "@assistant-ui/react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Copy, Square, FileText, Loader2, ExternalLink } from "lucide-react";
import type { DataMessagePartProps } from "@assistant-ui/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { pct } from "@/lib/utils";
import { useI18n, useFmt } from "@/lib/i18n";
import type { Source, UsageData } from "@/lib/api";

const MarkdownText = () => <MarkdownTextPrimitive remarkPlugins={[remarkGfm]} className="prose-sm text-sm leading-relaxed" />;

function SourcesPart({ data }: DataMessagePartProps<Source[]>) {
  const { t } = useI18n();
  if (!data?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t("thread.sources")}>
      {data.map((s: Source) => {
        const cls = "inline-flex items-center gap-1 rounded-md border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground";
        const inner = (
          <>
            <FileText className="size-3" />
            <span className="font-medium text-foreground">[{s.id}]</span>
            {s.title}{s.heading && s.heading !== s.title ? ` › ${s.heading}` : ""}
            {s.obsidian && <ExternalLink className="size-3" />}
          </>
        );
        return s.obsidian
          ? <a key={s.id} href={s.obsidian} title={`${t("thread.openInObsidian")}: ${s.path}`} className={`${cls} hover:bg-muted hover:text-foreground`}>{inner}</a>
          : <span key={s.id} title={`${s.path} · similarity ${s.score}`} className={cls}>{inner}</span>;
      })}
    </div>
  );
}

function UsagePart({ data }: DataMessagePartProps<UsageData>) {
  const { t } = useI18n();
  const fmt = useFmt();
  if (!data) return null;
  const { usage, estimate, mode } = data;
  const saved = estimate.rawPrompt - estimate.compactPrompt;
  return (
    <div data-testid="usage" className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground">
      <Badge variant="secondary">{mode === "compact" ? t("usage.compact") : t("usage.raw")}</Badge>
      <span>{t("usage.in")} <b className="text-foreground tabular-nums">{fmt(usage.inputTokens)}</b></span>
      <span>{t("usage.out")} <b className="text-foreground tabular-nums">{fmt(usage.outputTokens)}</b></span>
      <span>{usage.source === "model" ? t("usage.reported") : t("usage.estimated")}</span>
      {usage.costUsd != null && (
        <span title={data.model.startsWith("claude-cli:") ? t("usage.apiEquivalentHint") : undefined}>
          · ${usage.costUsd.toFixed(4)}{data.model.startsWith("claude-cli:") ? ` ${t("usage.apiEquivalent")}` : ""}
        </span>
      )}
      <span className="ml-auto flex items-center gap-1.5">
        <span title={t("usage.sameSections")}>{t("usage.rawToCompact", { raw: fmt(estimate.rawPrompt), compact: fmt(estimate.compactPrompt) })}</span>
        {saved > 0 && <Badge variant="good">−{pct(estimate.compactPrompt, estimate.rawPrompt)}</Badge>}
        <span title={t("usage.vsVaultHint")}>{t("usage.vsVault", { count: fmt(estimate.fullVault) })}</span>
        <Badge variant="good">−{pct(estimate.prompt, estimate.fullVault)}</Badge>
      </span>
    </div>
  );
}

const PART_COMPONENTS = {
  Text: MarkdownText,
  Source: () => null,
  data: { by_name: { sources: SourcesPart, usage: UsagePart } },
};

function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex justify-end py-2">
      <div className="max-w-[80%] rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground">
        <MessagePrimitive.Parts components={{ Text: TextOnly }} />
      </div>
    </MessagePrimitive.Root>
  );
}
const TextOnly = () => <MarkdownTextPrimitive className="text-sm" />;

/** Shown while the answer has no text yet (retrieval, model loading, thinking). */
function Pending() {
  const { t } = useI18n();
  const waiting = useAuiState((s: any) => s.message.status?.type === "running" && !s.message.content.some((p: any) => p.type === "text" && p.text));
  if (!waiting) return null;
  return (
    <div className="flex items-center gap-2 py-1 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" /> {t("thread.pending")}
    </div>
  );
}

function AssistantMessage() {
  const { t } = useI18n();
  return (
    <MessagePrimitive.Root className="group py-2">
      <div className="rounded-2xl border bg-card px-4 py-3 shadow-sm">
        <MessagePrimitive.Parts components={PART_COMPONENTS} />
        <Pending />
        <MessagePrimitive.Error>
          <ErrorPrimitive.Root className="mt-2 rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400" role="alert">
            <ErrorPrimitive.Message />
          </ErrorPrimitive.Root>
        </MessagePrimitive.Error>
      </div>
      <ActionBarPrimitive.Root hideWhenRunning autohide="not-last" className="mt-1 flex gap-1 opacity-70">
        <ActionBarPrimitive.Copy asChild>
          <Button variant="ghost" size="sm" aria-label={t("thread.copy")}><Copy /></Button>
        </ActionBarPrimitive.Copy>
      </ActionBarPrimitive.Root>
    </MessagePrimitive.Root>
  );
}

export function Thread({ suggestions }: { suggestions?: string[] }) {
  const { t } = useI18n();
  const list = suggestions ?? [t("thread.suggestion1"), t("thread.suggestion2"), t("thread.suggestion3")];
  return (
    <ThreadPrimitive.Root className="flex h-full flex-col">
      <ThreadPrimitive.Viewport className="flex-1 overflow-y-auto px-4">
        <div className="mx-auto max-w-3xl py-4">
          <ThreadPrimitive.Empty>
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <h2 className="text-xl font-semibold">{t("thread.emptyTitle")}</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                {t("thread.emptyText")}
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {list.map((s) => (
                  <ThreadPrimitive.Suggestion key={s} prompt={s} send asChild>
                    <Button variant="outline" size="sm">{s}</Button>
                  </ThreadPrimitive.Suggestion>
                ))}
              </div>
            </div>
          </ThreadPrimitive.Empty>
          <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
        </div>
      </ThreadPrimitive.Viewport>
      <div className="border-t bg-background px-4 py-3">
        <ComposerPrimitive.Root className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/40">
          <ComposerPrimitive.Input autoFocus rows={1} placeholder={t("thread.placeholder")} aria-label={t("thread.question")}
            className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground" />
          <ThreadPrimitive.If running={false}>
            <ComposerPrimitive.Send asChild>
              <Button size="icon" aria-label={t("thread.send")}><ArrowUp /></Button>
            </ComposerPrimitive.Send>
          </ThreadPrimitive.If>
          <ThreadPrimitive.If running>
            <ComposerPrimitive.Cancel asChild>
              <Button size="icon" variant="secondary" aria-label={t("thread.stop")}><Square /></Button>
            </ComposerPrimitive.Cancel>
          </ThreadPrimitive.If>
        </ComposerPrimitive.Root>
      </div>
    </ThreadPrimitive.Root>
  );
}
