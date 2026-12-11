import { Tiktoken } from "js-tiktoken/lite";
import o200k_base from "js-tiktoken/ranks/o200k_base";

let enc: Tiktoken | null = null;

/** Estimated token count (o200k_base). Real counts come from the model response. */
export function countTokens(text: string): number {
  if (!text) return 0;
  enc ??= new Tiktoken(o200k_base);
  return enc.encode(text).length;
}
