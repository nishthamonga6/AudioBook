import { perform, scoreScenes } from "./analysis/scenes";
import type { AnalysisSource, ChapterData, Segment, Teller } from "./types";

interface Source {
  _id: { toString(): string };
  rawText: string;
  lastPositionSeconds: number;
  analyzedSegments: Segment[];
  analysisSource?: AnalysisSource | null;
  analyzedAt?: Date | null;
  narrationBlocked: boolean;
  teller?: Teller | null;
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
  return {
    id: c._id.toString(),
    rawText: c.rawText,
    lastPositionSeconds: c.lastPositionSeconds,
    segments: perform(plain, c.teller),
    score: scoreScenes(plain),
    blocked: c.narrationBlocked,
    source: c.analysisSource ?? null,
    version: String(c.analyzedAt?.getTime() ?? 0),
  };
}
