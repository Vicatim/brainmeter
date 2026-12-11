import { test, expect } from "@playwright/test";

test("inbox: suggestion, preview, save only after confirming, never overwrite", async ({ page }) => {
  await page.goto("/#inbox");
  await page.getByLabel("Text", { exact: true }).fill("Kiwis are rich in vitamin C and taste a bit sour.");
  await page.getByRole("button", { name: "Suggest folder and title" }).click();
  await expect(page.getByTestId("inbox-preview")).toContainText("title: Test note");
  await expect(page.getByTestId("inbox-preview")).toContainText("Kiwis are rich in vitamin C");
  // nothing written yet
  let notes = await (await page.request.get("/api/notes")).json();
  expect(notes.some((n: { path: string }) => n.path.endsWith("test-note.md"))).toBe(false);
  await page.getByRole("button", { name: "Save as new note" }).click();
  await expect(page.getByRole("status")).toContainText("test-note.md");
  await expect.poll(async () => (await (await page.request.get("/api/notes")).json()).some((n: { path: string }) => n.path.endsWith("test-note.md"))).toBe(true);
  // same name again → refused, nothing overwritten
  await page.getByRole("button", { name: "Add another" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Something else entirely.");
  await page.getByRole("button", { name: "Suggest folder and title" }).click();
  await page.getByRole("button", { name: "Save as new note" }).click();
  await expect(page.getByRole("alert")).toContainText("already exists");
});

test("language: German UI, answers follow it, other languages get translated once", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Language").selectOption("de");
  await expect(page.getByRole("button", { name: "Einstellungen" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Frag deine Notizen" })).toBeVisible();
  // a language without a file: the banner offers a one-time translation
  page.once("dialog", (d) => d.accept("es"));
  await page.getByLabel("Sprache").selectOption("__other");
  await expect(page.getByText(/texts are not translated yet/)).toBeVisible();
  await page.getByRole("button", { name: /Translate with/ }).click();
  await expect(page.getByText(/^\[es\] /).first()).toBeVisible();
  const es = await (await page.request.get("/api/locales/es")).json();
  expect(es.missing).toEqual([]);
  expect(es.messages["nav.settings"]).toBe("[es] Settings");
  await page.getByLabel(/Language/).selectOption("en");
});

test("setup wizard: folder, model test, index, suggestions", async ({ page }) => {
  await page.request.put("/api/settings", { data: { setupDone: false } });
  await page.goto("/");
  await expect(page.getByText("Welcome to brainmeter")).toBeVisible();
  await expect(page.getByText(/Added: notes/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/Works: replied in/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/Done: \d+ notes/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/What do my notes say about/).first()).toBeVisible();
  await page.getByRole("button", { name: "Start chatting" }).click();
  await expect(page.getByRole("button", { name: /What do my notes say about/ }).first()).toBeVisible();
  expect((await (await page.request.get("/api/setup")).json()).done).toBe(true);
});

test("settings: a missing folder is reported", async ({ page }) => {
  await page.goto("/#settings");
  await page.getByLabel("Folder path").fill("/does/not/exist");
  await page.getByRole("button", { name: "Add folder" }).click();
  await expect(page.getByRole("alert")).toContainText("folder not found");
});

test("right-to-left: Arabic mirrors the layout, English switches it back", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("dir", "ltr");
  const aside = page.locator("aside").first();
  const main = page.getByRole("heading", { name: "Ask your notes" });
  // LTR: the session panel sits right of the chat
  expect((await aside.boundingBox())!.x).toBeGreaterThan((await main.boundingBox())!.x);
  page.once("dialog", (d) => d.accept("ar"));
  await page.getByLabel("Language").selectOption("__other");
  await expect(html).toHaveAttribute("lang", "ar");
  // untranslated: English fallback texts stay left to right
  await expect(page.getByText(/texts are not translated yet/)).toBeVisible();
  await expect(html).toHaveAttribute("dir", "ltr");
  await page.getByRole("button", { name: /Translate with/ }).click();
  await expect(page.getByText(/^\[ar\] /).first()).toBeVisible();
  await expect(html).toHaveAttribute("dir", "rtl");
  // RTL: the same panel moves to the left, its border to the inline start (now the right edge)
  await expect.poll(async () => (await aside.boundingBox())!.x).toBeLessThan((await main.boundingBox())!.x);
  expect(await aside.evaluate((el) => getComputedStyle(el).borderRightWidth)).toBe("1px");
  // after a reload the saved language keeps the direction
  await page.reload();
  await expect(html).toHaveAttribute("dir", "rtl");
  await page.getByLabel(/Language/).selectOption("en");
  await expect(html).toHaveAttribute("dir", "ltr");
});

test("answer language: the question's language by default, the interface language when set", async ({ page }) => {
  await page.goto("/");
  const ask = async (q: string) => {
    await page.getByLabel("Question").fill(q);
    await page.getByLabel("Question").press("Enter");
  };
  // the fake model echoes the language rule it was given
  await ask("Which tram should I take in Lisbon?");
  await expect(page.getByText("(language: question, else English)")).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  const always = page.getByLabel("Always answer in the interface language");
  await expect(always).not.toBeChecked();
  await always.click(); // controlled: checked once the server saved it
  await expect(always).toBeChecked();
  await expect.poll(async () => (await (await page.request.get("/api/settings")).json()).answerInUiLanguage).toBe(true);
  await page.getByRole("button", { name: "Chat" }).click();
  await ask("When do I plant out tomatoes?");
  await expect(page.getByText("(language: always English)")).toBeVisible();
  // leave the shared test server as it was
  await page.request.put("/api/settings", { data: { answerInUiLanguage: false } });
});
