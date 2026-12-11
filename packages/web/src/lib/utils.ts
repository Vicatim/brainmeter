import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const fmt = (n: number | undefined | null) => (n == null ? "–" : n.toLocaleString("en-US"));
export const pct = (part: number, whole: number) => (whole ? `${((1 - part / whole) * 100).toFixed(1)}%` : "–");
