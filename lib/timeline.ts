import type { Segment } from "./types";

// Real clip lengths differ per voice and are unknown until played, so positions are kept on an
// estimated timeline. It depends only on the text, which makes saved positions reliable.
const WORDS_PER_SECOND = 2.7;

export interface Timeline {
  /** Start of each segment in seconds, plus the total at the end. */
  starts: number[];
  speech: number[];
  total: number;
}

export function buildTimeline(segments: Segment[]): Timeline {
  const starts: number[] = [];
  const speech: number[] = [];
  let t = 0;
  for (const s of segments) {
    starts.push(t);
    const secs = Math.max(0.6, s.text.split(/\s+/).length / WORDS_PER_SECOND / s.rate);
    speech.push(secs);
    t += secs + s.pauseAfterMs / 1000;
  }
  return { starts, speech, total: t };
}

export function locate({ starts, speech, total }: Timeline, seconds: number) {
  const t = Math.min(Math.max(0, seconds), Math.max(0, total - 0.01));
  let index = starts.findLastIndex((s) => s <= t);
  if (index < 0) index = 0;
  const fraction = speech[index] ? (t - starts[index]) / speech[index] : 0;
  // Landed in the pause: start the next segment instead.
  return fraction >= 1 && index < starts.length - 1 ? { index: index + 1, fraction: 0 } : { index, fraction: Math.min(fraction, 0.99) };
}

export const minutesFor = (wordCount: number) => Math.max(1, Math.round(wordCount / WORDS_PER_SECOND / 60));
export const roughSeconds = (wordCount: number) => (wordCount / WORDS_PER_SECOND) * 1.15;

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}
