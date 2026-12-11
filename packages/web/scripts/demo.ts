/**
 * Records the demo GIF for the README.
 *   bun scripts/demo.ts [--url http://localhost:8791] [--out ../../docs/demo.gif]
 * Expects a running server with ONLY the example notes (see README, "Demo").
 * Needs ffmpeg for the GIF conversion.
 */
import { chromium } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const argv = process.argv.slice(2);
const arg = (n: string, d: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1]! : d; };
const url = arg("--url", "http://localhost:8791");
const out = resolve(arg("--out", "../../docs/demo.gif"));
const frameDir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-demo-"));

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: { width: 1200, height: 720 }, locale: "en-US" });
const shots = resolve(arg("--shots", "../../docs/screenshots"));
const page = await context.newPage();

// Frames via the Chrome DevTools screencast (no Playwright ffmpeg download needed).
const frames: { file: string; t: number }[] = [];
const cdp = await context.newCDPSession(page);
cdp.on("Page.screencastFrame", async (f: { data: string; sessionId: number; metadata: { timestamp: number } }) => {
  const file = join(frameDir, `f${String(frames.length).padStart(5, "0")}.jpg`);
  writeFileSync(file, Buffer.from(f.data, "base64"));
  frames.push({ file, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, everyNthFrame: 1 });
const pause = (ms: number) => page.waitForTimeout(ms);
const done = async () => {
  await page.getByText("Searching notes").first().waitFor({ state: "hidden", timeout: 90_000 }).catch(() => {});
  await page.getByTestId("usage").last().waitFor({ timeout: 90_000 });
};

await page.goto(url);
await pause(1200);
await page.getByLabel("Question").pressSequentially("Which tram should I take in Lisbon?", { delay: 35 });
await page.getByLabel("Question").press("Enter");
await done();
await pause(2500);
await page.getByRole("radio", { name: "Raw" }).click();
await pause(600);
await page.getByLabel("Question").pressSequentially("How can I make SQLite bulk inserts faster?", { delay: 35 });
await page.getByLabel("Question").press("Enter");
await done();
await pause(2500);
await page.screenshot({ path: join(shots, "chat.png") });
await page.getByRole("button", { name: "Raw vs. compact" }).click();
await pause(1200);
await page.getByRole("button", { name: /Sourdough bread/ }).click();
await pause(1800);
await page.getByLabel("Question to measure").pressSequentially("How do Docker volumes work?", { delay: 35 });
await page.getByRole("button", { name: "Measure" }).click();
await pause(2500);
await page.screenshot({ path: join(shots, "compare.png") });
await cdp.send("Page.stopScreencast");
await context.close();
await browser.close();

// Frames arrive only when the page changes: keep each one on screen until the next (concat demuxer durations).
const list = frames.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.04, ((frames[i + 1]?.t ?? f.t + 2) - f.t)).toFixed(3)}`).join("\n") + `\nfile '${frames.at(-1)!.file}'\n`;
const listFile = join(frameDir, "frames.txt");
writeFileSync(listFile, list);
const ff = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-vf",
  "fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", out]);
if (ff.exitCode !== 0) { console.error(ff.stderr.toString()); process.exit(1); }
console.log(`wrote ${out} from ${frames.length} frames (${frameDir})`);
