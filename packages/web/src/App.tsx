import { useEffect, useState } from "react";
import { Brain } from "lucide-react";
import { ChatPage } from "@/chat";
import { ComparePage } from "@/compare";
import { SettingsPage } from "@/settings";
import { InboxPage } from "@/inbox";
import { SetupWizard } from "@/setup";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { LanguagePicker, TranslationBanner } from "@/components/language-picker";
import { cn } from "@/lib/utils";

type Tab = "chat" | "inbox" | "compare" | "settings";
const TABS: Tab[] = ["chat", "inbox", "compare", "settings"];
const fromHash = (): Tab => (TABS.find((t) => location.hash === `#${t}`) ?? "chat");

function Shell() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>(fromHash);
  const [model, setModel] = useState("");
  const [setup, setSetup] = useState<boolean | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/setup").then((r) => r.json()).then((s) => setSetup(!s.done)).catch(() => setSetup(false));
    const on = () => setTab(fromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = (next: Tab) => { setTab(next); history.replaceState(null, "", next === "chat" ? "#" : `#${next}`); };

  if (setup === null) return null;
  if (setup) {
    return (
      <div className="h-dvh overflow-y-auto">
        <SetupWizard onDone={(r) => { if (r.model) setModel(r.model); setSuggestions(r.suggestions); setSetup(false); go("chat"); }} />
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-4 border-b px-4 py-2.5">
        <div className="flex items-center gap-2 font-semibold"><Brain className="size-5 text-primary" /> {t("app.title")}</div>
        <nav className="flex gap-1 overflow-x-auto" aria-label="Pages">
          {TABS.map((id) => (
            <button key={id} onClick={() => go(id)} aria-current={tab === id ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-md px-3 py-1 text-sm", tab === id ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
              {t(`nav.${id}`)}
            </button>
          ))}
        </nav>
        <span className="ml-auto hidden text-xs text-muted-foreground lg:block">{t("app.tagline")}</span>
        <LanguagePicker />
      </header>
      <TranslationBanner model={model} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("h-full", tab !== "chat" && "hidden")}><ChatPage model={model} setModel={setModel} suggestions={suggestions} /></div>
        {tab === "inbox" && <InboxPage model={model} />}
        {tab === "compare" && <ComparePage />}
        {tab === "settings" && <SettingsPage onSetup={() => setSetup(true)} />}
      </main>
    </div>
  );
}

export function App() {
  return <I18nProvider><Shell /></I18nProvider>;
}
