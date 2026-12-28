export const BED_TIMES = [15, 30, 45, 60] as const;
/** The last stretch, in which everything gets quieter and slower. */
export const FADE_MS = 5 * 60_000;

export interface Dim {
  volume: number;
  rate: number;
}
export const AWAKE: Dim = { volume: 1, rate: 1 };
const LOWEST: Dim = { volume: 0.08, rate: 0.8 };

/** How loud and how fast the reading is with this much time left. */
export function fadeAt(leftMs: number): Dim {
  const part = Math.min(1, Math.max(0, leftMs / FADE_MS));
  const mix = (k: keyof Dim) => Math.round((LOWEST[k] + (1 - LOWEST[k]) * part) * 1000) / 1000;
  return { volume: mix("volume"), rate: mix("rate") };
}

/** Where somebody was when the reading began to fade. */
export interface Asleep {
  chapterId: string;
  seconds: number;
}
const KEY = "voxbook-asleep-";
/** Kept here only when the server could not be reached. */
export function keepAsleep(bookId: string, asleep: Asleep | null) {
  try {
    if (asleep) localStorage.setItem(KEY + bookId, JSON.stringify(asleep));
    else localStorage.removeItem(KEY + bookId);
  } catch {}
}
export function keptAsleep(bookId: string): Asleep | null {
  try {
    const { chapterId, seconds } = JSON.parse(localStorage.getItem(KEY + bookId) ?? "null") ?? {};
    return typeof chapterId === "string" && typeof seconds === "number" ? { chapterId, seconds } : null;
  } catch {
    return null;
  }
}
export function forgetAsleep() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(KEY)) localStorage.removeItem(key);
}
