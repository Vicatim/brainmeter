import { describe, expect, test } from "bun:test";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { connect } from "node:net";
import { loadConfig } from "../src/index";

describe("listen address", () => {
  test("defaults to 127.0.0.1; HOST opens it", () => {
    expect(loadConfig({}).host).toBe("127.0.0.1");
    expect(loadConfig({ HOST: "" }).host).toBe("127.0.0.1"); // empty value in .env = default
    expect(loadConfig({ HOST: "0.0.0.0" }).host).toBe("0.0.0.0");
  });

  // the real entry point: reachable on loopback, not on this computer's network address
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  const canConnect = (host: string, port: number) => new Promise<boolean>((resolve) => {
    const s = connect({ host, port }, () => { s.destroy(); resolve(true); });
    s.on("error", () => resolve(false));
    s.setTimeout(1000, () => { s.destroy(); resolve(false); });
  });

  test("the server is not reachable from the network by default", async () => {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const env = { ...process.env, PORT: String(port), BRAIN_DB: ":memory:", EMBEDDER: "hash", BRAIN_SETUP_DONE: "1", CLAUDE_CLI_ENABLED: "0",
      OLLAMA_BASE_URL: "http://127.0.0.1:9", NOTES_DIR: join(import.meta.dir, "../../../examples/notes") } as Record<string, string>;
    delete env.HOST;
    const proc = Bun.spawn([process.execPath, `--env-file=${process.platform === "win32" ? "NUL" : "/dev/null"}`, join(import.meta.dir, "../src/main.ts")], { env, stdout: "pipe", stderr: "pipe" });
    try {
      let up = false;
      for (let i = 0; i < 100 && !up; i++) { up = await canConnect("127.0.0.1", port); if (!up) await Bun.sleep(100); }
      expect(up).toBe(true);
      if (lan) expect(await canConnect(lan, port)).toBe(false);
    } finally {
      proc.kill();
      await proc.exited;
    }
  }, 20_000);
});
