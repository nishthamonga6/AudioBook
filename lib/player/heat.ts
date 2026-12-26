import { speech } from "../analysis/speech";
import type { Segment } from "../types";

const PEAK =
  /\b(?:orgasm\w*|climax\w*|com(?:e|ing) (?:for|undone|apart|hard)|came (?:hard|undone|apart)|cum(?:s|ming)?|releas(?:e|es|ed)|explod\w+|shatter\w*|(?:over|off) the edge|scream(?:s|ed|ing)?|cr(?:y|ies|ied) out)\b/gi;
const RISING =
  /\b(?:moan\w*|gasp\w*|pant(?:s|ed|ing)?|groan\w*|whimper\w*|trembl\w+|quiver\w*|shudder\w*|arch(?:es|ed|ing)?|harder|faster|deeper|thrust\w*|pound\w*|grind\w*|writh\w+|beg(?:s|ged|ging)?|oh god|don['’]t stop|please|breathless\w*|clench\w*|throb\w*)\b/gi;

export interface Heat {
  /** 0 = slow and hushed, 1 = the peak of an intimate scene. */
  level: number;
  /** The quiet right after a peak. */
  after: boolean;
}
const cache = new WeakMap<Segment[], Heat[]>();
const COLD: Heat = { level: 0, after: false };

/** How far an intimate scene has built up at each line. It rises and falls over several lines, never in jumps. */
export function heat(segments: Segment[]): Heat[] {
  const known = cache.get(segments);
  if (known) return known;
  const raw = segments.map((s) =>
    s.mood === "sensual" ? Math.min(1, 0.6 * (s.text.match(PEAK)?.length ?? 0) + 0.2 * (s.text.match(RISING)?.length ?? 0) + (/!/.test(s.text) ? 0.15 : 0)) : 0,
  );
  const level = segments.map((s, i) => {
    if (s.mood !== "sensual") return 0;
    let sum = 0;
    let weight = 0;
    for (let k = -3; k <= 3; k++) {
      if (segments[i + k]?.mood !== "sensual") continue;
      sum += raw[i + k] * (4 - Math.abs(k));
      weight += 4 - Math.abs(k);
    }
    return Math.min(1, (sum / weight) * 1.4);
  });
  const out = level.map((l, i): Heat => {
    if (segments[i].mood !== "sensual") return COLD;
    const before = Math.max(0, ...level.slice(Math.max(0, i - 6), i));
    return { level: l, after: before >= 0.65 && l < 0.35 };
  });
  cache.set(segments, out);
  return out;
}

/** What the voice is given to say. Close to the peak, spoken lines catch their breath at the commas. No word changes. */
export function spokenText(segments: Segment[], index: number) {
  const { text } = segments[index];
  return speech(segments)[index] && heat(segments)[index].level >= 0.5 ? text.replace(/,(?= )/g, "…") : text;
}
