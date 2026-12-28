import { perform, scoreScenes } from "./analysis/scenes";
import { guessTeller } from "./analysis/teller";
import type { AnalysisSource, ChapterAudio, ChapterData, Segment, Teller } from "./types";

import { isSilent } from "./upload-limit";

interface Source {
  _id: { toString(): string };
  rawText: string;
  lastPositionSeconds: number;
  analyzedSegments: Segment[];
  analysisSource?: AnalysisSource | null;
  analyzedAt?: Date | null;
  narrationBlocked: boolean;
  teller?: Teller | null;
  audio?: { [K in keyof ChapterAudio]?: ChapterAudio[K] | null } | null;
}

export function toChapterData(c: Source): ChapterData {
  const plain = c.analyzedSegments.map(({ text, pov, mood, rate, pauseAfterMs, paragraph }) => ({
    text,
    pov,
    mood,
    rate,
    pauseAfterMs,
    paragraph,
  }));
  // Until the AI has looked, a careful guess is better than always starting with the woman's voice.
  const teller = c.teller ?? (c.analysisSource === "llm" ? null : guessTeller(c.rawText));
  return {
    id: c._id.toString(),
    rawText: c.rawText,
    lastPositionSeconds: c.lastPositionSeconds,
    segments: perform(plain, teller),
    score: scoreScenes(plain),
    blocked: c.narrationBlocked,
    // Lines are numbered, so a recording only fits while the text is cut the same way.
    audio: !c.narrationBlocked && c.audio?.make && !isSilent(c.audio) && c.audio.cues?.length === plain.length ? (c.audio as ChapterAudio) : null,
    source: c.analysisSource ?? null,
    version: String(c.analyzedAt?.getTime() ?? 0),
  };
}
