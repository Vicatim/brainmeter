import { test, expect } from "@playwright/test";

test("chat answers with sources and token usage", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Ask your notes" })).toBeVisible();
  await expect(page.getByLabel("Model")).toHaveValue("fake:echo");
  await page.getByLabel("Question").fill("Which tram should I take in Lisbon?");
  await page.getByLabel("Question").press("Enter");
  await expect(page.getByText("This is a test answer based on your notes [1].")).toBeVisible();
  await expect(page.getByLabel("Sources")).toContainText("Lisbon trip");
  const usage = page.getByTestId("usage");
  await expect(usage).toContainText("compact");
  await expect(usage).toContainText("vs. whole vault");
  await expect(page.getByText("Answers").locator("..")).toContainText("1");
});

test("raw mode is sent to the server", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Raw" }).click();
  await page.getByRole("button", { name: "When do I plant out tomatoes?" }).click();
  await expect(page.getByTestId("usage")).toContainText("raw");
  await expect(page.getByLabel("Sources")).toContainText("Garden plan");
});

test("compare page shows raw vs compact for a note and a question", async ({ page }) => {
  await page.goto("/#compare");
  await expect(page.getByText("Raw tokens")).toBeVisible();
  await page.getByRole("button", { name: /Sourdough bread/ }).click();
  await expect(page.getByText("tags[3]: cooking,baking,sourdough")).toBeVisible();
  await page.getByLabel("Question to measure").fill("How do Docker volumes work?");
  await page.getByRole("button", { name: "Measure" }).click();
  await expect(page.getByText("tech/docker-basics.md › Volumes")).toBeVisible();
});
