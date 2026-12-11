import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extract, propose, renderNote, saveNote, slugify, htmlToText, folderTree, createApp, Store, hashEmbedder, Library, type Providers } from "../src/index";

const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-inbox-"));
const embedder = hashEmbedder();

function vault() {
  const dir = tmp();
  mkdirSync(join(dir, "cooking"), { recursive: true });
  mkdirSync(join(dir, "tech/db"), { recursive: true });
  writeFileSync(join(dir, "cooking/bread.md"), "# Bread\nflour and water\n");
  writeFileSync(join(dir, "tech/db/sqlite.md"), "# SQLite\nWAL mode\n");
  return dir;
}

function modelReturning(answer: string): Providers & { lastSystem: string } {
  const p = {
    lastSystem: "",
    async list() { return [{ id: "fake:x", provider: "ollama" as const, label: "x", available: true }]; },
    stream(_id: string, system: string) {
      p.lastSystem = system;
      async function* g() { yield answer; }
      return { textStream: g(), usage: Promise.resolve({ inputTokens: 5, outputTokens: 1, source: "model" as const }) };
    },
  };
  return p;
}

describe("extract", () => {
  test("text, markdown file, html link", async () => {
    expect((await extract({ text: "  hello  " })).text).toBe("hello");
    expect((await extract({ file: { name: "a.md", base64: Buffer.from("# A\nx").toString("base64") } })).title).toBe("a");
    const fakeFetch = (async () => new Response("<html><head><title>Kiwi facts</title></head><body><nav>menu</nav><article><h2>Vitamins</h2><p>Kiwis &amp; vitamin C.</p><script>x()</script></article></body></html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    const r = await extract({ url: "https://example.org/kiwi" }, fakeFetch);
    expect(r.title).toBe("Kiwi facts");
    expect(r.text).toBe("## Vitamins\nKiwis & vitamin C.");
    await expect(extract({ url: "file:///etc/passwd" })).rejects.toThrow(/http/);
    await expect(extract({ file: { name: "x.exe", base64: "" } })).rejects.toThrow(/unsupported/);
    await expect(extract({})).rejects.toThrow(/nothing to import/);
  });

  test("pdf", async () => {
    // smallest valid PDF with the text "Hello PDF"
    const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 41>>stream
BT /F1 18 Tf 20 40 Td (Hello PDF) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
    const r = await extract({ file: { name: "doc.pdf", base64: Buffer.from(pdf).toString("base64") } });
    expect(r.text).toContain("Hello PDF");
  });
});

describe("propose and save", () => {
  test("folder tree lists sub folders with label prefix", () => {
    const dir = vault();
    expect(folderTree([{ path: dir, label: "notes" }])).toEqual(["notes", "notes/cooking", "notes/tech", "notes/tech/db"]);
  });

  test("model proposal is validated against existing folders", async () => {
    const dir = vault();
    const folders = [{ path: dir, label: "notes" }];
    const good = await propose("SQLite is fast", "", folders, modelReturning('```json\n{"folder":"notes/tech/db","title":"SQLite Tipps","tags":["DB","sqlite"],"summary":"Kurz."}\n```'), "fake:x", "de");
    expect(good).toEqual({ folder: "notes/tech/db", title: "SQLite Tipps", tags: ["db", "sqlite"], summary: "Kurz.", filename: "sqlite-tipps.md" });
    const invented = await propose("x", "Hint", folders, modelReturning('{"folder":"../../etc","title":""}'), "fake:x");
    expect(invented.folder).toBe("notes");
    expect(invented.title).toBe("Hint");
  });

  test("save writes a new file, never overwrites, stays inside the folder", () => {
    const dir = vault();
    const folders = [{ path: dir, label: "notes" }];
    const md = renderNote({ title: "Kiwi", tags: ["fruit"], summary: "Green.", body: "Kiwis are rich in vitamin C.", source: "https://example.org", date: "2026-12-11" });
    expect(md).toBe("---\ntitle: Kiwi\ntags: [fruit]\nsummary: Green.\nsource: https://example.org\ncreated: 2026-12-11\n---\n\n# Kiwi\n\nKiwis are rich in vitamin C.\n");
    const r = saveNote(folders, { folder: "notes/cooking", filename: "kiwi.md" }, md);
    expect(readFileSync(r.path, "utf8")).toBe(md);
    expect(() => saveNote(folders, { folder: "notes/cooking", filename: "kiwi.md" }, "other")).toThrow(/already exists/);
    expect(readFileSync(r.path, "utf8")).toBe(md);
    expect(() => saveNote(folders, { folder: "notes/cooking", filename: "bread.md" }, "x")).toThrow(/already exists/);
    expect(readFileSync(join(dir, "cooking/bread.md"), "utf8")).toBe("# Bread\nflour and water\n");
    expect(() => saveNote(folders, { folder: "notes/../..", filename: "evil.md" }, "x")).toThrow(/leaves/);
    expect(() => saveNote(folders, { folder: "notes", filename: "../evil.md" }, "x")).toThrow(/no slashes/);
    expect(() => saveNote(folders, { folder: "other", filename: "a.md" }, "x")).toThrow(/unknown folder/);
  });

  test("slugify", () => {
    expect(slugify("Größe & Übersicht: SQLite!")).toBe("grosse-ubersicht-sqlite");
    expect(slugify("???")).toBe("note");
  });

  test("htmlToText keeps headings and list items", () => {
    expect(htmlToText("<body><h1>T</h1><ul><li>a</li><li>b</li></ul></body>").text).toBe("# T\n- a\n- b");
  });
});

describe("api", () => {
  test("inbox flow needs confirmation and indexes the new note", async () => {
    const dir = vault();
    const store = new Store();
    const library = new Library(store, embedder, null, { folderPaths: [dir] });
    await library.indexAll();
    const model = modelReturning('{"folder":"' + library.settings.folders[0]!.label + '/cooking","title":"Kiwi","tags":["fruit"],"summary":"Green fruit."}');
    const app = createApp({ store, embedder, providers: model, defaultModel: "fake:x", library });
    const post = (path: string, body: unknown) => app.request(path, { method: "POST", body: JSON.stringify(body) });
    const ex = await (await post("/api/inbox/extract", { text: "Kiwis are rich in vitamin C." })).json();
    const prop = await (await post("/api/inbox/propose", { text: ex.text, lang: "en" })).json();
    expect(prop.filename).toBe("kiwi.md");
    expect(model.lastSystem).toContain("cooking");
    const note = { ...prop, body: ex.text };
    expect((await post("/api/inbox/save", note)).status).toBe(400); // no confirm flag
    expect(existsSync(join(dir, "cooking/kiwi.md"))).toBe(false);
    const saved = await post("/api/inbox/save", { ...note, confirm: true });
    expect(saved.status).toBe(201);
    expect(existsSync(join(dir, "cooking/kiwi.md"))).toBe(true);
    const again = await post("/api/inbox/save", { ...note, confirm: true });
    expect(again.status).toBe(400);
    expect((await again.json()).error).toMatch(/already exists/);
    await library.idle();
    expect(store.notes().some((n) => n.path.endsWith("cooking/kiwi.md"))).toBe(true);
    library.close();
  });

  test("setup: connection test, suggestions, flag", async () => {
    const store = new Store();
    const library = new Library(store, embedder, null, { folderPaths: [join(import.meta.dir, "../../../examples/notes")] });
    await library.indexAll();
    const app = createApp({ store, embedder, providers: modelReturning("OK"), defaultModel: "fake:x", library, examplesDir: "/x" });
    expect(await (await app.request("/api/setup")).json()).toEqual({ done: false, folders: 1, examplesDir: "/x" });
    const t = await (await app.request("/api/models/test", { method: "POST", body: "{}" })).json();
    expect(t.ok).toBe(true);
    expect(t.reply).toBe("OK");
    const failing: Providers = { async list() { return []; }, stream() { throw new Error("Ollama not running"); } };
    const app2 = createApp({ store, embedder, providers: failing, defaultModel: "fake:x", library });
    expect(await (await app2.request("/api/models/test", { method: "POST", body: "{}" })).json()).toMatchObject({ ok: false, error: "Ollama not running" });
    const sugg = await (await app.request("/api/setup/suggestions")).json();
    expect(sugg.length).toBe(3);
    expect(new Set(sugg.map((s: any) => s.path.split("/").slice(0, -1).join("/"))).size).toBe(3);
    await app.request("/api/settings", { method: "PUT", body: JSON.stringify({ setupDone: true }) });
    expect((await (await app.request("/api/setup")).json()).done).toBe(true);
    library.close();
  });
});
