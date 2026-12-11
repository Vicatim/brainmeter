import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Locales, parseJsonObject, systemPromptFor, createApp, Store, hashEmbedder, Library, type Providers } from "../src/index";

const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-loc-"));
const SHIPPED = join(import.meta.dir, "../../../locales");

function setup(files: Record<string, object>) {
  const shipped = tmp(), local = join(tmp(), "locales");
  for (const [lang, m] of Object.entries(files)) writeFileSync(join(shipped, `${lang}.json`), JSON.stringify(m));
  return new Locales(shipped, local);
}

/** Fake model: "translates" by prefixing, optionally breaking one placeholder. */
function fakeTranslator(breakKey?: string): Providers & { calls: number } {
  const p = {
    calls: 0,
    async list() { return []; },
    stream(_id: string, _system: string, messages: { content: string }[]) {
      p.calls++;
      const src = JSON.parse(messages[0]!.content) as Record<string, string>;
      const out = Object.fromEntries(Object.entries(src).map(([k, v]) => [k, k === breakKey ? "kaputt" : `ES:${v}`]));
      async function* gen() { yield "Here you go:\n```json\n"; yield JSON.stringify(out); yield "\n```"; }
      return { textStream: gen(), usage: Promise.resolve(null) };
    },
  };
  return p;
}

describe("shipped locales", () => {
  test("de and tr have every key of en, with the same placeholders", () => {
    const en = JSON.parse(readFileSync(join(SHIPPED, "en.json"), "utf8"));
    const ph = (s: string) => (s.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).sort().join(",");
    for (const lang of ["de", "tr"]) {
      const m = JSON.parse(readFileSync(join(SHIPPED, `${lang}.json`), "utf8"));
      const missing = Object.keys(en).filter((k) => !m[k]);
      expect({ lang, missing }).toEqual({ lang, missing: [] });
      const broken = Object.keys(en).filter((k) => ph(en[k]) !== ph(m[k]));
      expect({ lang, broken }).toEqual({ lang, broken: [] });
    }
  });
});

describe("Locales", () => {
  test("falls back to English key by key and lists languages", () => {
    const l = setup({ en: { a: "Hello", b: "{count} notes" }, de: { a: "Hallo" } });
    const de = l.get("de");
    expect(de.messages).toEqual({ a: "Hallo", b: "{count} notes" });
    expect(de.missing).toEqual(["b"]);
    expect(l.list().map((x) => [x.lang, x.missing])).toEqual([["de", 1], ["en", 0]]);
    expect(() => l.get("../etc")).toThrow(/invalid/);
  });

  test("translates missing keys once, keeps placeholders, marks the file", async () => {
    const l = setup({ en: { a: "Hello", b: "{count} notes", c: "Bye {name}" } });
    const model = fakeTranslator("c");
    const r = await l.translateMissing("es", model, "fake:x");
    expect(r).toEqual({ lang: "es", translated: 2, rejected: ["c"] });
    const es = l.get("es");
    expect(es.messages).toEqual({ a: "ES:Hello", b: "ES:{count} notes", c: "Bye {name}" });
    expect(es.machineTranslated.sort()).toEqual(["a", "b"]);
    expect(es.meta?.machineTranslated).toBe(true);
    const file = JSON.parse(readFileSync(join(l.localDir!, "es.json"), "utf8"));
    expect(file._meta.model).toBe("fake:x");
    expect(l.list().find((x) => x.lang === "es")?.machineTranslated).toBe(true);
    // second run only asks for what is still missing
    const again = await l.translateMissing("es", fakeTranslator(), "fake:x");
    expect(again.translated).toBe(1);
  });

  test("shipped translations win over local ones; new keys in a shipped language can be filled", async () => {
    const l = setup({ en: { a: "Hello", b: "New text" }, de: { a: "Hallo" } });
    await l.translateMissing("de", fakeTranslator(), "fake:x");
    expect(l.get("de").messages).toEqual({ a: "Hallo", b: "ES:New text" });
    expect(l.get("de").machineTranslated).toEqual(["b"]);
  });

  test("parseJsonObject tolerates fences and chatter", () => {
    expect(parseJsonObject('Sure!\n```json\n{"a":"b"}\n```')).toEqual({ a: "b" });
    expect(parseJsonObject("no json here")).toBeNull();
  });
});

describe("answer language and api", () => {
  test("system prompt: language of the question, UI language only as fallback", () => {
    const p = systemPromptFor("de");
    expect(p).toContain("Answer in the language of the latest question, whatever language the notes are in.");
    expect(p).toContain("If the question has no clear language (only a keyword, a name, code or a few characters), answer in German.");
    expect(p).not.toContain("Always answer");
    // without a (valid) UI language: just the language of the question
    expect(systemPromptFor()).toContain("Answer in the language of the latest question.");
    expect(systemPromptFor()).not.toContain("no clear language");
    expect(systemPromptFor("x; drop")).toContain("Answer in the language of the latest question.");
    expect(systemPromptFor("x; drop", { alwaysUi: true })).not.toContain("Always answer");
  });

  test("system prompt: 'always answer in the interface language'", () => {
    const p = systemPromptFor("tr", { alwaysUi: true });
    expect(p).toContain("Always answer in Turkish, whatever language the question and the notes are in.");
    expect(p).not.toContain("no clear language");
    expect(p).toContain("Cite sources"); // the rest of the prompt stays
  });

  test("the setting is off by default and steers chat and inbox prompts", async () => {
    const dir = tmp();
    mkdirSync(join(dir, "notes"));
    writeFileSync(join(dir, "notes", "a.md"), "# Tram\nTake tram 28.\n");
    const systems: string[] = [];
    const capture: Providers = {
      async list() { return []; },
      stream(_id: string, system: string) {
        systems.push(system);
        const text = system.includes("file new information") ? JSON.stringify({ folder: "notes", title: "T", tags: ["x"], summary: "S" }) : "ok";
        async function* gen() { yield text; }
        return { textStream: gen(), usage: Promise.resolve(null) };
      },
    };
    const store = new Store();
    const library = new Library(store, hashEmbedder(), null);
    await library.update({ folders: [join(dir, "notes")] });
    await library.idle();
    expect(library.settings.answerInUiLanguage).toBe(false);
    const app = createApp({ store, embedder: hashEmbedder(), providers: capture, defaultModel: "fake:x", library });
    const ask = async () => (await app.request("/api/chat", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang: "de", messages: [{ role: "user", content: "Which tram?" }] }) })).text();
    const inbox = () => app.request("/api/inbox/propose", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Bonjour", lang: "de" }) });

    await ask(); await inbox();
    expect(systems[0]).toContain("no clear language");
    expect(systems[0]).toContain("answer in German.");
    expect(systems[1]).toContain("Write title and summary in the language of the text (if the text has no clear language");
    expect(systems[1]).toContain(": German)");

    const put = await app.request("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ answerInUiLanguage: true }) });
    expect((await put.json()).answerInUiLanguage).toBe(true);
    await ask(); await inbox();
    expect(systems[2]).toContain("Always answer in German");
    expect(systems[3]).toContain("Write title and summary in German.");
    library.close();
  });

  test("locale endpoints", async () => {
    const store = new Store();
    const library = new Library(store, hashEmbedder(), null);
    const l = setup({ en: { a: "Hello" } });
    const app = createApp({ store, embedder: hashEmbedder(), providers: fakeTranslator(), defaultModel: "fake:x", library, locales: l });
    expect((await (await app.request("/api/locales/en")).json()).messages).toEqual({ a: "Hello" });
    expect((await app.request("/api/locales/..%2Fx")).status).toBe(400);
    const tr = await app.request("/api/locales/fr/translate", { method: "POST", body: "{}" });
    expect((await tr.json()).translated).toBe(1);
    expect((await (await app.request("/api/locales/fr")).json()).messages).toEqual({ a: "ES:Hello" });
    expect((await (await app.request("/api/locales")).json()).map((x: any) => x.lang)).toEqual(["en", "fr"]);
  });
});
