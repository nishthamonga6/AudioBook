import { nameSpeakers } from "./analysis/characters";
import { perform, scoreScenes } from "./analysis/scenes";
import { guessTeller } from "./analysis/teller";
import type { AnalysisSource, ChapterAudio, ChapterData, Segment, Teller } from "./types";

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

interface Cast {
  fullCast?: boolean | null;
  characters?: { name?: string | null; aliases?: string[] | null; gender?: string | null }[] | null;
}

export function toChapterData(c: Source, book: Cast): ChapterData {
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
  const people = (book.fullCast && book.characters) || [];
  const named = people.flatMap((p) => (p.name ? [{ name: p.name, aliases: p.aliases ?? [], gender: p.gender === "male" || p.gender === "female" ? p.gender : null }] : []));
  return {
    id: c._id.toString(),
    rawText: c.rawText,
    lastPositionSeconds: c.lastPositionSeconds,
    segments: nameSpeakers(perform(plain, teller), named, c.analysisSource === "llm"),
    score: scoreScenes(plain),
    blocked: c.narrationBlocked,
    // Lines are numbered, so a recording only fits while the text is cut the same way.
    audio: !c.narrationBlocked && c.audio?.make && c.audio.cues?.length === plain.length ? (c.audio as ChapterAudio) : null,
    source: c.analysisSource ?? null,
    version: String(c.analyzedAt?.getTime() ?? 0),
  };
}
