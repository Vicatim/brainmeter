import { useEffect, useState } from "react";

export type ServerEvent =
  | { type: "hello" }
  | { type: "index-start"; folder: string }
  | { type: "index-progress"; folder: string; done: number; total: number }
  | { type: "index-done"; folder: string; result: { files: number; added: number; removed: number; errors: { path: string; error: string }[] }; ms: number }
  | { type: "index-error"; folder: string; error: string }
  | { type: "settings" };

type Listener = (e: ServerEvent) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;

function connect() {
  if (source) return;
  source = new EventSource("/api/events");
  source.onmessage = (m) => { try { const e = JSON.parse(m.data) as ServerEvent; for (const l of listeners) l(e); } catch { /* ignore */ } };
}

/** Subscribes to server events (index runs, settings changes). One shared connection. */
export function useServerEvents(fn: Listener) {
  useEffect(() => {
    connect();
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, [fn]);
}

/** A counter that increases whenever the index or the settings change: use it as a refresh key. */
export function useIndexVersion() {
  const [v, setV] = useState(0);
  const [fn] = useState<Listener>(() => (e: ServerEvent) => { if (e.type === "index-done" || e.type === "settings") setV((x) => x + 1); });
  useServerEvents(fn);
  return v;
}
