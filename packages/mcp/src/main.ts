#!/usr/bin/env bun
/**
 * brainmeter MCP server (stdio). Uses the same index and settings as the web app.
 *   claude mcp add brainmeter -- bun /path/to/brainmeter/packages/mcp/src/main.ts
 * stdout carries the protocol, so every log line goes to stderr.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig, openBrain } from "@brainmeter/server";
import { createMcpServer } from "./server";

const log = (m: string) => process.stderr.write(`[brainmeter] ${m}\n`);
const { store, embedder, library } = await openBrain(loadConfig(), { log });
if (!library.settings.folders.length) log("no note folders configured: set NOTES_DIR or add a folder in the web app");
// Bring the index up to date (unchanged files are skipped), then keep it fresh.
await library.indexAll();
library.syncWatchers();

const server = createMcpServer({ store, embedder, library });
await server.connect(new StdioServerTransport());
log(`ready: ${store.stats().notes} notes, embeddings ${embedder.id}`);

const stop = () => { library.close(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.stdin.on("close", stop);
