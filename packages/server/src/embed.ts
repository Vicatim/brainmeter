import { embedMany } from "ai";
import { createOllama } from "ollama-ai-provider-v2";

export type EmbedKind = "query" | "document";
export interface Embedder { id: string; embed(texts: string[], kind?: EmbedKind): Promise<Float32Array[]> }

/**
 * Offline fallback: feature hashing over word unigrams and bigrams.
 * Deterministic and dependency free, good enough for tests and as a
 * keyword-ish search when no embedding model is installed.
 */
export function hashEmbedder(dims = 1024): Embedder {
  const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  return {
    id: `hash-${dims}`,
    async embed(texts) {
      return texts.map((t) => {
        const v = new Float32Array(dims);
        const words = t.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]{2,}/gu) ?? [];
        for (let i = 0; i < words.length; i++) {
          const w = words[i]!;
          v[hash(w) % dims]! += 1;
          if (w.length > 5) v[hash(w.slice(0, 5)) % dims]! += 0.5; // crude stemming
          if (i > 0) v[hash(words[i - 1] + " " + w) % dims]! += 0.5;
        }
        return normalize(v);
      });
    },
  };
}

export function ollamaEmbedder(model = "nomic-embed-text", baseURL = "http://localhost:11434/api"): Embedder {
  const ollama = createOllama({ baseURL });
  const em = ollama.embedding(model);
  return {
    id: `ollama:${model}`,
    async embed(texts, kind = "document") {
      // nomic-embed-text expects task prefixes
      const prefix = model.startsWith("nomic") ? (kind === "query" ? "search_query: " : "search_document: ") : "";
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 32) {
        // nomic-embed-text has a 2k context; cut very long inputs
        const batch = texts.slice(i, i + 32).map((t) => prefix + t.slice(0, 6000));
        const { embeddings } = await embedMany({ model: em, values: batch });
        for (const e of embeddings) out.push(normalize(Float32Array.from(e)));
      }
      return out;
    },
  };
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i]! /= n;
  return v;
}

/** Dot product of two normalized vectors = cosine similarity. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!;
  return s;
}
