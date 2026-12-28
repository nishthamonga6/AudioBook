import type { Series } from "./series";

export const POVS = ["male", "female", "narrator"] as const;
export const MOODS = ["neutral", "romantic", "dramatic", "sensual", "suspense"] as const;
/** What the person speaking feels right now. A scene has a mood, every line in it has a feeling. */
export const FEELS = ["calm", "tense", "fear", "anger", "harsh", "sad", "joy", "tender", "desire", "urgent"] as const;
export type Feel = (typeof FEELS)[number];
/** A hint, clearly, or with everything they have. */
export const POWERS = [1, 2, 3] as const;
export type Power = (typeof POWERS)[number];
export type Pov = (typeof POVS)[number];
export type Mood = (typeof MOODS)[number];
/** Where a book came from: a file, the Discover page, or written here. */
export type FileType = "pdf" | "docx" | "csv" | "xlsx" | "discover" | "story";
/** Who tells the chapter: the gender of a first-person storyteller, or "none" for an outside narrator. */
export type Teller = "male" | "female" | "none";
/** Background music: one track per mood, plus two that a mood alone cannot tell apart. */
export type Score = Mood | "action" | "sad";
export type AnalysisSource = "llm" | "rules";

export interface Segment {
  text: string;
  pov: Pov;
  mood: Mood;
  feel?: Feel;
  power?: Power;
  /** Speaking rate, 0.8 to 1.15. */
  rate: number;
  pauseAfterMs: number;
  /** Which paragraph of the chapter this belongs to, so the reader can lay it out. */
  paragraph: number;
  /** Spoken by somebody other than the storyteller, who may be of the same gender. */
  other?: boolean;
  /** The character who says it, when the book makes that clear. */
  speaker?: string;
}

export interface ParsedChapter {
  title: string;
  text: string;
}

export type BookStatus = "new" | "listening" | "finished";

export interface ShelfBook {
  id: string;
  title: string;
  fileType: FileType;
  moodTags: Mood[];
  totalChapters: number;
  completedChapters: number;
  progress: number;
  status: BookStatus;
  createdAt: string;
  series: Series | null;
}

/** A chapter's recording, made on a computer and played the same everywhere. */
export interface ChapterAudio {
  make: string;
  pieces: number;
  size: number;
  seconds: number;
  /** When each line starts, in seconds. */
  cues: number[];
  /** Which voices and which way of acting made it (see madeWith). Missing on the first recordings. */
  made?: string;
}

export interface ChapterMeta {
  id: string;
  chapterNumber: number;
  title: string;
  isCompleted: boolean;
  /** There is a recording to play on any device. */
  recorded: boolean;
  made?: string;
  /** Characters who speak in it. */
  speakers?: string[];
  /** Its recording was deleted by hand. */
  audioOff?: boolean;
  minutes: number;
}

/** Everything synced to the account, for the Saved page. */
export interface SyncedAudio {
  used: number;
  limit: number;
  /** What still fits. Less than limit - used when the shared database is nearly full. */
  left: number;
  books: { id: string; title: string; chapters: { id: string; chapterNumber: number; title: string; bytes: number; outdated: boolean }[] }[];
}

export interface ChapterData {
  id: string;
  rawText: string;
  lastPositionSeconds: number;
  segments: Segment[];
  /** Background music for each segment. */
  score: Score[];
  blocked: boolean;
  /** A mature chapter, and the account has not said yet that those are allowed. Comes without the text. */
  ask?: boolean;
  /** Stopped by the word rules, and only an AI could clear it, which has not been allowed. */
  needsAi?: boolean;
  audio: ChapterAudio | null;
  source: AnalysisSource | null;
  /** Changes on every new analysis, so cached audio is never stale. */
  version: string;
  notice?: string;
  /** The AI version is not made yet; these labels come from the word rules. */
  pending?: boolean;
}
