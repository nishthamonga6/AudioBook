import { speech } from "../analysis/speech";
import type { Segment } from "../types";

const PEAK =
  /\b(?:orgasm\w*|climax\w*|com(?:e|ing) (?:for|undone|apart|hard|inside)|came (?:hard|undone|apart|inside)|cum(?:s|ming)?|releas(?:e|es|ed)|explod\w+|shatter\w*|(?:over|off) the edge|scream(?:s|ed|ing)?|cr(?:y|ies|ied) out)\b/gi;
const RISING =
  /\b(?:moan\w*|gasp\w*|pant(?:s|ed|ing)?|groan\w*|growl\w*|whimper\w*|trembl\w+|quiver\w*|shudder\w*|shak(?:e|es|ing)|arch(?:es|ed|ing)?|harder|faster|deeper|thrust\w*|pound\w*|slam\w*|grind\w*|writh\w+|beg(?:s|ged|ging)?|oh god|don['’]t stop|please|breathless\w*|clench\w*|tighten\w*|throb\w*|ach(?:e|es|ing)|desperate\w*|fuck\w*|cock|pussy|clit|nipples?|suck\w*|lick\w*|strok(?:e|es|ed|ing)|inside (?:me|her|of)|wet(?:ness)?)\b/gi;

export interface Heat {
  /** 0 = slow and hushed, 1 = the peak of an intimate scene. */
  level: number;
  /** The quiet right after a peak. */
  after: boolean;
}
const cache = new WeakMap<Segment[], Heat[]>();
const COLD: Heat = { level: 0, after: false };

const GAP = 3; // this many ordinary lines in between do not end a scene

/**
 * How far an intimate scene has built up at each line. Every scene is measured against its own strongest moment:
 * most of a real scene is plain storytelling, so counting words alone left it flat from start to end.
 */
export function heat(segments: Segment[]): Heat[] {
  const known = cache.get(segments);
  if (known) return known;
  const out: Heat[] = segments.map(() => COLD);
  const raw = segments.map((s) =>
    s.mood === "sensual" ? Math.min(1.6, 0.6 * (s.text.match(PEAK)?.length ?? 0) + 0.2 * (s.text.match(RISING)?.length ?? 0) + (/!/.test(s.text) ? 0.15 : 0)) : 0,
  );
  for (let from = 0; from < segments.length; from++) {
    if (segments[from].mood !== "sensual") continue;
    let to = from;
    for (let k = from; k < segments.length && k - to <= GAP; k++) if (segments[k].mood === "sensual") to = k;
    const lines: number[] = [];
    for (let i = from; i <= to; i++) if (segments[i].mood === "sensual") lines.push(i);
    const smooth = lines.map((_, n) => {
      let sum = 0;
      let weight = 0;
      for (let k = Math.max(0, n - 3); k <= Math.min(lines.length - 1, n + 3); k++) {
        sum += raw[lines[k]] * (4 - Math.abs(k - n));
        weight += 4 - Math.abs(k - n);
      }
      return sum / weight;
    });
    const top = Math.max(...smooth);
    const peak = top > 0 ? smooth.indexOf(top) : lines.length - 1;
    // A scene of only a few lines, or without a strong moment, stays tender.
    const height = top === 0 || lines.length < 4 ? 0.5 : Math.min(1, 0.7 + top);
    lines.forEach((i, n) => {
      // Tension grows on the way there, also in lines that only tell what happens, and eases off afterwards.
      const tension = n <= peak ? 0.2 + 0.35 * (n / Math.max(1, peak)) : 0.4 * Math.max(0, 1 - (n - peak) / 6);
      const level = Math.min(1, Math.max(tension, top ? (smooth[n] / top) * height : 0));
      out[i] = { level, after: height > 0.65 && n > peak && level < 0.35 };
    });
    from = to;
  }
  cache.set(segments, out);
  return out;
}

/** What the voice is given to say. Close to the peak it catches its breath at the commas, spoken lines sooner. No word changes. */
export function spokenText(segments: Segment[], index: number) {
  const { text, feel, power = 1, mood } = segments[index];
  const said = speech(segments)[index];
  if (said && mood !== "sensual" && power >= 2) {
    // Fear and grief stumble, anger and joy burst out. The voice hears that in the signs between the words.
    if (feel === "fear" || feel === "sad") return text.replace(/,(?= )/g, "…");
    if ((feel === "anger" || feel === "joy" || feel === "urgent") && (power === 3 || /!/.test(text))) return text.replace(/(?<!\.)[.,](["”»]?)$/, "!$1");
  }
  return heat(segments)[index].level >= (speech(segments)[index] ? 0.45 : 0.75) ? text.replace(/,(?= )/g, "…") : text;
}
