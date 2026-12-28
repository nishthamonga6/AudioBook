import { FEELS, MOODS, POVS, type AnalysisSource, type Mood, type Segment, type Teller } from "../types";
import { analyzeWithLlm, clearedByReview, llmProvider, ProhibitedContent, Refused, type Label } from "./llm";
import { analyzeWithRules, sexualisesMinors } from "./rules";
import { isPower } from "./feelings";
import { toUnits } from "./units";

export interface Analysis {
  segments: Segment[];
  source: AnalysisSource;
  blocked: boolean;
  notice?: string;
  /** The AI would not label this text, so the word rules did. Asking again would not help. */
  refused?: boolean;
  /** The AI answered about every line it was willing to read. */
  complete?: boolean;
}

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;

/** Lays AI labels over the rule-based result, ignoring anything out of range. */
export function mergeLabels(base: Segment[], labels: Label[]): Segment[] {
  const byIndex = new Map(labels.map((l) => [l.i, l]));
  return base.map((s, i) => {
    const l = byIndex.get(i);
    if (!l) return s;
    return {
      ...s,
      pov: POVS.includes(l.pov) ? l.pov : s.pov,
      mood: MOODS.includes(l.mood) ? l.mood : s.mood,
      ...(l.feel && FEELS.includes(l.feel) ? { feel: l.feel, power: isPower(l.power) ? l.power : 2 } : {}),
      rate: clamp(l.rate, 0.8, 1.15, s.rate),
      pauseAfterMs: Math.round(clamp(l.pauseAfterMs, 0, 3000, s.pauseAfterMs)),
    };
  });
}

const blocked: Analysis = { segments: [], source: "rules", blocked: true };

/** Instant, without AI. */
export function analyzeByRules(rawText: string, teller?: Teller | null): Analysis {
  if (sexualisesMinors(rawText)) return blocked;
  return { segments: analyzeWithRules(toUnits(rawText), teller), source: "rules", blocked: false };
}

export async function analyzeChapter(rawText: string, teller?: Teller | null, mayAsk = true): Promise<Analysis> {
  const rough = analyzeByRules(rawText, teller);
  if (!mayAsk || !llmProvider()) return rough;
  // Words alone cannot tell a scene from a mention, a rescue or a bystander, so a careful read decides.
  if (rough.blocked) {
    const { cleared, answered } = await clearedByReview(rawText);
    if (!cleared) return { ...blocked, source: answered ? "llm" : "rules" };
  }
  const units = toUnits(rawText);
  const base = analyzeWithRules(units, teller);
  try {
    const answer = await analyzeWithLlm(units, teller, rough.blocked ? 60_000 : undefined); // a cleared chapter needs this answer
    if (answer.minorInSexualContent) return { ...blocked, source: "llm" };
    // The second check, piece by piece, has a gap: keep it blocked.
    if (rough.blocked && answer.gaps) return blocked;
    return { segments: mergeLabels(base, answer.segments), source: "llm", blocked: false, complete: !answer.unanswered };
  } catch (err) {
    if (err instanceof ProhibitedContent) return { ...blocked, source: "llm" };
    if (!(err instanceof Refused)) console.error(err);
    // The second check, piece by piece, did not happen: keep it blocked until it has.
    if (rough.blocked) return blocked;
    if (err instanceof Refused) return { segments: base, source: "rules", blocked: false, refused: true };
    return {
      segments: base,
      source: "rules",
      blocked: false,
      notice: "AI scene detection did not answer, so built-in rules set the voices for now.",
    };
  }
}

/** Moods that cover a real share of the text, strongest first. */
export function topMoods(segments: Segment[]): Mood[] {
  if (!segments.length) return [];
  const size = new Map<Mood, number>();
  let total = 0;
  for (const s of segments) {
    size.set(s.mood, (size.get(s.mood) ?? 0) + s.text.length);
    total += s.text.length;
  }
  const tags = [...size]
    .filter(([m, n]) => m !== "neutral" && n / total >= 0.08)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m);
  return tags.length ? tags : ["neutral"];
}
