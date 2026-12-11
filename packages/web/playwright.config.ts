import { defineConfig } from "@playwright/test";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// E2E_PORT when 8790 is taken by something else
const PORT = Number(process.env.E2E_PORT || 8790);
// The inbox writes files: the test server works on a throwaway copy of the example notes.
const notes = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "brain-e2e-"));
cpSync(join(import.meta.dirname, "../../examples/notes"), join(notes, "notes"), { recursive: true });

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  workers: 1,
  // Uses the installed Google Chrome (no browser download). Set PW_CHANNEL="" to use Playwright's own Chromium.
  use: { baseURL: `http://localhost:${PORT}`, channel: process.env.PW_CHANNEL === undefined ? "chrome" : process.env.PW_CHANNEL || undefined, headless: true, locale: "en-US" },
  webServer: {
    // Builds the UI, then serves it with the example notes, offline embeddings and a test model.
    command: "bunx --bun vite build && bun ../server/src/main.ts",
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      NOTES_DIR: join(notes, "notes"),
      BRAIN_DB: ":memory:",
      EMBEDDER: "hash",
      BRAIN_FAKE_MODEL: "1",
      BRAIN_SETUP_DONE: "1",
      DEFAULT_MODEL: "fake:echo",
      CLAUDE_CLI_ENABLED: "0",
      OLLAMA_BASE_URL: "http://127.0.0.1:9",
    },
  },
});
