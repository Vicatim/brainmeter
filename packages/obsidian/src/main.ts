import { App, FileSystemAdapter, ItemView, MarkdownRenderer, Notice, Plugin, PluginSettingTab, Setting, WorkspaceLeaf, setIcon } from "obsidian";
import { BrainmeterClient, tokenLine, vaultFile, type ChatTurn, type Source } from "./client";

const VIEW = "brainmeter-chat";

interface Settings { serverUrl: string; mode: "server" | "compact" | "raw"; model: string }
const DEFAULTS: Settings = { serverUrl: "http://127.0.0.1:8787", mode: "server", model: "" };

export default class BrainmeterPlugin extends Plugin {
  settings: Settings = { ...DEFAULTS };

  get client() { return new BrainmeterClient(this.settings.serverUrl); }

  async onload() {
    this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<Settings> | null) };
    this.registerView(VIEW, (leaf) => new ChatView(leaf, this));
    this.addRibbonIcon("gauge", "Ask your notes (brainmeter)", () => this.openChat());
    this.addCommand({ id: "open-chat", name: "Open chat", callback: () => this.openChat() });
    this.addCommand({ id: "add-vault", name: "Add this vault to brainmeter", callback: () => this.addVault() });
    this.addCommand({
      id: "ask-selection", name: "Ask about the selection",
      editorCallback: async (editor) => {
        const text = editor.getSelection().trim();
        if (!text) return new Notice("Select some text first.");
        (await this.openChat())?.ask(text);
      },
    });
    this.addSettingTab(new BrainmeterSettingTab(this.app, this));
  }

  async openChat(): Promise<ChatView | null> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
    return leaf.view instanceof ChatView ? leaf.view : null;
  }

  vaultPath(): string | null {
    const a = this.app.vault.adapter;
    return a instanceof FileSystemAdapter ? a.getBasePath() : null;
  }

  async addVault() {
    const path = this.vaultPath();
    if (!path) return new Notice("This vault has no folder on disk.");
    try {
      const r = await this.client.addFolder(path);
      new Notice(r.added ? "brainmeter is indexing this vault." : "This vault is already a brainmeter folder.");
    } catch (e) {
      new Notice(`brainmeter: ${errorText(e, this.settings.serverUrl)}`);
    }
  }

  async saveSettings() { await this.saveData(this.settings); }
}

function errorText(e: unknown, url: string): string {
  const msg = e instanceof Error ? e.message : String(e);
  return /fetch|network|ECONNREFUSED/i.test(msg) ? `no server at ${url}. Start brainmeter (desktop app or "bun run start").` : msg;
}

class ChatView extends ItemView {
  private history: ChatTurn[] = [];
  private list!: HTMLElement;
  private input!: HTMLTextAreaElement;
  private button!: HTMLButtonElement;
  private statusEl!: HTMLElement;
  private abort: AbortController | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: BrainmeterPlugin) { super(leaf); }

  getViewType() { return VIEW; }
  getDisplayText() { return "brainmeter"; }
  getIcon() { return "gauge"; }

  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass("brainmeter-view");
    const head = root.createDiv("brainmeter-head");
    head.createSpan({ text: "Ask your notes", cls: "brainmeter-title" });
    this.statusEl = head.createSpan({ cls: "brainmeter-status" });
    const clear = head.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "New chat" } });
    setIcon(clear, "rotate-ccw");
    clear.onclick = () => { this.history = []; this.list.empty(); };
    this.list = root.createDiv("brainmeter-list");
    const form = root.createDiv("brainmeter-form");
    this.input = form.createEl("textarea", { attr: { placeholder: "Ask a question about your notes…", rows: "3" } });
    this.button = form.createEl("button", { text: "Ask", cls: "mod-cta" });
    this.button.onclick = () => (this.abort ? this.abort.abort() : this.ask(this.input.value));
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!this.abort) this.ask(this.input.value); }
    });
    await this.refreshStatus();
  }

  async onClose() { this.abort?.abort(); }

  private async refreshStatus() {
    try {
      const h = await this.plugin.client.health();
      this.statusEl.setText(`${h.notes.toLocaleString("en-US")} notes`);
      this.statusEl.removeClass("is-error");
    } catch (e) {
      this.statusEl.setText("offline");
      this.statusEl.addClass("is-error");
      this.statusEl.title = errorText(e, this.plugin.settings.serverUrl);
    }
  }

  async ask(question: string) {
    question = question.trim();
    if (!question || this.abort) return;
    this.input.value = "";
    this.list.createDiv({ cls: "brainmeter-msg is-user", text: question });
    const msg = this.list.createDiv("brainmeter-msg is-assistant");
    const body = msg.createDiv({ cls: "brainmeter-answer", text: "Searching notes…" });
    const sourcesEl = msg.createDiv("brainmeter-sources");
    const usageEl = msg.createDiv("brainmeter-usage");
    this.history.push({ role: "user", content: question });
    this.abort = new AbortController();
    this.button.setText("Stop");
    const { mode, model } = this.plugin.settings;
    let answer = "";
    let renderTimer: number | null = null;
    const render = async () => {
      body.empty();
      await MarkdownRenderer.render(this.app, answer, body, "", this);
    };
    try {
      for await (const ev of this.plugin.client.ask(this.history, { mode: mode === "server" ? undefined : mode, model: model || undefined, lang: "en" }, this.abort.signal)) {
        if (ev.type === "text") {
          answer += ev.delta;
          // re-render at most every 120 ms while streaming
          renderTimer ??= window.setTimeout(() => { renderTimer = null; void render(); }, 120);
        } else if (ev.type === "sources") this.showSources(sourcesEl, ev.sources);
        else if (ev.type === "usage") usageEl.setText(tokenLine(ev.usage));
        else if (ev.type === "error") throw new Error(ev.message);
      }
      if (renderTimer) window.clearTimeout(renderTimer);
      await render();
      this.history.push({ role: "assistant", content: answer });
    } catch (e) {
      if (renderTimer) window.clearTimeout(renderTimer);
      if ((e as Error).name === "AbortError") { if (answer) await render(); usageEl.setText("stopped"); }
      else { body.setText(errorText(e, this.plugin.settings.serverUrl)); body.addClass("is-error"); }
      this.history.pop(); // keep the question out of the history when there is no answer
    } finally {
      this.abort = null;
      this.button.setText("Ask");
      this.list.scrollTop = this.list.scrollHeight;
      void this.refreshStatus();
    }
  }

  private showSources(el: HTMLElement, sources: Source[]) {
    el.empty();
    const vault = this.app.vault.getName();
    for (const s of sources) {
      const file = vaultFile(s, vault);
      const label = `[${s.id}] ${s.title}${s.heading && s.heading !== s.title ? " › " + s.heading : ""}`;
      const a = el.createEl("a", { text: label, cls: "brainmeter-source", attr: { title: s.path } });
      if (file) a.onclick = (e) => { e.preventDefault(); void this.app.workspace.openLinkText(file, "", e.metaKey || e.ctrlKey); };
      else if (s.obsidian) a.href = s.obsidian; // a note in another vault
      else a.addClass("is-outside");
    }
  }
}

class BrainmeterSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: BrainmeterPlugin) { super(app, plugin); }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("Server URL").setDesc("Where the brainmeter server runs (desktop app or `bun run start`).")
      .addText((t) => t.setPlaceholder(DEFAULTS.serverUrl).setValue(this.plugin.settings.serverUrl).onChange(async (v) => {
        this.plugin.settings.serverUrl = v.trim() || DEFAULTS.serverUrl;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl).setName("Format").setDesc("What the model gets: the compact format saves tokens, raw sends the Markdown as written.")
      .addDropdown((d) => d.addOptions({ server: "Server setting", compact: "Compact", raw: "Raw" }).setValue(this.plugin.settings.mode).onChange(async (v) => {
        this.plugin.settings.mode = v as Settings["mode"];
        await this.plugin.saveSettings();
      }));
    const model = new Setting(containerEl).setName("Model").setDesc("Leave on the server default or pick one the server offers.");
    model.addDropdown(async (d) => {
      d.addOption("", "Server default");
      try {
        const r = await this.plugin.client.models();
        for (const m of r.models.filter((x) => x.available !== false)) d.addOption(m.id, m.label ?? m.id);
      } catch { model.setDesc("The server is not reachable; start it to choose a model."); }
      d.setValue(this.plugin.settings.model).onChange(async (v) => {
        this.plugin.settings.model = v;
        await this.plugin.saveSettings();
      });
    });
    new Setting(containerEl).setName("Index this vault").setDesc("Adds this vault's folder to brainmeter. Files stay where they are; brainmeter only reads them.")
      .addButton((b) => b.setButtonText("Add vault").onClick(() => this.plugin.addVault()));
  }
}
