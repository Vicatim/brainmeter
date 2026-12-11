import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, existsSync, readFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { watch } from "node:fs";
import { Store, hashEmbedder, Library, labelFor, createApp, type Providers, type LibraryEvent } from "../src/index";

const EX = join(import.meta.dir, "../../../examples/notes");
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-lib-"));
const embedder = hashEmbedder();
const noProviders: Providers = { async list() { return []; }, stream() { throw new Error("no model"); } };

function folderWith(files: Record<string, string>) {
  const dir = tmp();
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), c); }
  return dir;
}

/** Some environments (sandboxes, some network drives) deliver no file events; the watcher test needs them. */
async function fileEventsWork(): Promise<boolean> {
  const dir = tmp();
  return new Promise((res) => {
    let w: ReturnType<typeof watch> | undefined;
    const done = (ok: boolean) => { w?.close(); res(ok); };
    try { w = watch(dir, () => done(true)); } catch { return res(false); }
    setTimeout(() => writeFileSync(join(dir, "probe.md"), "x"), 50);
    setTimeout(() => done(false), 1000);
  });
}
const HAS_FILE_EVENTS = await fileEventsWork();
if (!HAS_FILE_EVENTS) console.warn("no file events in this environment: skipping the watcher test (polling is tested instead)");

describe("labels", () => {
  test("unique and path safe", () => {
    expect(labelFor("/a/My Notes", new Set())).toBe("my-notes");
    expect(labelFor("/b/notes", new Set(["notes"]))).toBe("notes-2");
  });
});

describe("library", () => {
  test("several folders share one index with prefixes; removing a folder drops its notes", async () => {
    const a = folderWith({ "x.md": "# Alpha\nabout apples\n" });
    const b = folderWith({ "y.md": "# Beta\nabout bananas\n", "sub/z.md": "# Zeta\nzebras\n" });
    const store = new Store();
    const lib = new Library(store, embedder, null);
    await lib.update({ folders: [a, b] }); await lib.idle();
    const paths = store.notes().map((n) => n.path);
    const [la, lb] = lib.settings.folders.map((f) => f.label);
    expect(paths).toEqual([`${la}/x.md`, `${lb}/sub/z.md`, `${lb}/y.md`].sort());
    await lib.update({ folders: [b] }); await lib.idle();
    expect(store.notes().map((n) => n.path).every((p) => p.startsWith(`${lb}/`))).toBe(true);
    expect(store.stats().notes).toBe(2);
    lib.close();
  });

  test("settings are validated and saved to disk", async () => {
    const dir = tmp();
    const settingsPath = join(dir, "settings.json");
    const lib = new Library(new Store(), embedder, settingsPath, { folderPaths: [EX] });
    await expect(lib.update({ folders: [join(dir, "missing")] })).rejects.toThrow(/folder not found/);
    await expect(lib.update({ topK: 0 })).rejects.toThrow(/topK/);
    await expect(lib.update({ mode: "weird" as any })).rejects.toThrow(/mode/);
    await lib.update({ topK: 3, mode: "raw" });
    const saved = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(saved.topK).toBe(3);
    expect(saved.folders[0].label).toBe("notes");
    const again = new Library(new Store(), embedder, settingsPath);
    expect(again.settings.mode).toBe("raw");
    lib.close(); again.close();
  });

  test("unreadable or broken files are reported, the rest is indexed", async () => {
    const dir = folderWith({ "ok.md": "# Fine\ntext\n" });
    mkdirSync(join(dir, "trap.md")); // a folder named like a note
    writeFileSync(join(dir, "trap.md", "inner.md"), "# Inner\nstill fine\n");
    const store = new Store();
    const lib = new Library(store, embedder, null);
    await lib.update({ folders: [dir] }); await lib.idle();
    expect(store.stats().notes).toBe(2);
    lib.close();
  });

  test("an embedder that fails on one note does not stop the run", async () => {
    const dir = folderWith({ "a.md": "# A\nfine\n", "b.md": "# B\nPOISON\n", "c.md": "# C\nfine\n" });
    const flaky = { id: "flaky", async embed(t: string[]) { if (t.some((x) => x.includes("POISON"))) throw new Error("bad input"); return embedder.embed(t); } };
    const store = new Store();
    const events: LibraryEvent[] = [];
    const lib = new Library(store, flaky, null);
    lib.on((e) => events.push(e));
    await lib.update({ folders: [dir] }); await lib.idle();
    const done = events.find((e) => e.type === "index-done") as Extract<LibraryEvent, { type: "index-done" }>;
    expect(done.result.added).toBe(2);
    expect(done.result.errors).toEqual([{ path: `${lib.settings.folders[0]!.label}/b.md`, error: "bad input" }]);
    lib.close();
  });

  test.skipIf(!HAS_FILE_EVENTS)("watcher re-indexes new and changed notes", async () => {
    const dir = tmp();
    cpSync(EX, dir, { recursive: true });
    const store = new Store();
    const lib = new Library(store, embedder, null);
    await lib.update({ folders: [dir] }); await lib.idle();
    lib.syncWatchers();
    const label = lib.settings.folders[0]!.label;
    const next = (pred: (e: LibraryEvent) => boolean) => new Promise<LibraryEvent>((res, rej) => {
      const t = setTimeout(() => rej(new Error("no index event")), 5000);
      const off = lib.on((e) => { if (pred(e)) { clearTimeout(t); off(); res(e); } });
    });
    const added = next((e) => e.type === "index-done" && e.result.added > 0);
    writeFileSync(join(dir, "new-note.md"), "# Kiwi\nKiwis are rich in vitamin C.\n");
    await added;
    expect(store.notes().some((n) => n.path === `${label}/new-note.md`)).toBe(true);
    const changed = next((e) => e.type === "index-done" && e.result.added > 0);
    appendFileSync(join(dir, "new-note.md"), "\nAlso: kiwis taste sour.\n");
    await changed;
    expect(store.note(store.notes().find((n) => n.path === `${label}/new-note.md`)!.id)!.raw).toContain("sour");
    lib.close();
  });
});

test("polling picks up changes without file events", async () => {
  const dir = folderWith({ "a.md": "# A\nfirst\n" });
  const store = new Store();
  const lib = new Library(store, embedder, null, { watch: false });
  await lib.update({ folders: [dir] }); await lib.idle();
  lib.startPolling(0.2);
  writeFileSync(join(dir, "b.md"), "# B\nsecond\n");
  for (let i = 0; i < 30 && store.stats().notes < 2; i++) await new Promise((r) => setTimeout(r, 100));
  expect(store.stats().notes).toBe(2);
  lib.close();
});

describe("settings api", () => {
  test("GET/PUT settings, status and errors as JSON", async () => {
    const store = new Store();
    const library = new Library(store, embedder, null, { folderPaths: [EX] });
    await library.indexAll();
    const app = createApp({ store, embedder, providers: noProviders, defaultModel: "x", library });
    expect((await (await app.request("/api/settings")).json()).folders[0].label).toBe("notes");
    const bad = await app.request("/api/settings", { method: "PUT", body: JSON.stringify({ topK: 99 }) });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/topK/);
    const ok = await app.request("/api/settings", { method: "PUT", body: JSON.stringify({ topK: 2 }) });
    expect((await ok.json()).topK).toBe(2);
    const s = await (await app.request("/api/search?q=tram")).json();
    expect(s.sources.length).toBe(2);
    const st = await (await app.request("/api/status")).json();
    expect(st.folders[0].notes).toBe(12);
    expect(st.stats.notes).toBe(12);
    library.close();
  });

  test("chat without notes explains what to do", async () => {
    const store = new Store();
    const library = new Library(store, embedder, null);
    const app = createApp({ store, embedder, providers: noProviders, defaultModel: "x", library });
    const res = await app.request("/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
    expect(await res.text()).toContain("No notes indexed yet");
    expect((await app.request("/api/chat", { method: "POST", body: JSON.stringify({}) })).status).toBe(400);
  });

  test("events stream sends hello and index events", async () => {
    const store = new Store();
    const library = new Library(store, embedder, null);
    const app = createApp({ store, embedder, providers: noProviders, defaultModel: "x", library });
    const res = await app.request("/api/events");
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect((await reader.read()).value).toContain('"hello"');
    void library.update({ folders: [EX] });
    let text = "";
    while (!text.includes("index-done")) text += (await reader.read()).value;
    expect(text).toContain('"settings"');
    await reader.cancel();
    library.close();
  });
});

describe("Obsidian vaults", () => {
  test("links point into the vault, also for a subfolder of it", async () => {
    const vault = folderWith({ "Garden Notes/Compost heap.md": "# Compost\nGreen and brown.\n" });
    mkdirSync(join(vault, ".obsidian"));
    const plain = folderWith({ "a.md": "# A\n" });
    const lib = new Library(new Store(":memory:"), hashEmbedder(), null);
    await lib.update({ folders: [join(vault, "Garden Notes"), plain] });
    const [sub, other] = lib.settings.folders;
    const url = lib.obsidianUrl(`${sub!.label}/Compost heap.md`)!;
    const name = basename(vault);
    expect(url).toBe(`obsidian://open?vault=${encodeURIComponent(name)}&file=${encodeURIComponent("Garden Notes/Compost heap.md")}`);
    expect(lib.obsidianUrl(`${other!.label}/a.md`)).toBeUndefined();
    expect(lib.status().folders.map((f) => f.vault)).toEqual([name, null]);
    await lib.idle();
    lib.close();
  });
});
