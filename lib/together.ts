/** Listening together: what the host sends, and how everybody else follows. */
export const EMOJI = ["❤️", "😂", "😮", "😢", "🔥", "👏"] as const;
export type Emoji = (typeof EMOJI)[number];
export const MAX_PEOPLE = 20;
export const BEAT_MS = 2000;
/** Without a sign of the host for this long, everybody pauses. */
export const AWAY_MS = 15_000;

export interface Position {
  chapterId: string;
  line: number;
  fraction: number;
  playing: boolean;
}
export interface RoomState {
  position: Position;
  /** How long ago the host said so. */
  age: number;
  people: { name: string; host: boolean; me: boolean }[];
  reactions: { id: string; emoji: string; name: string }[];
}
/** Uploaded books never leave their owner. Only free books and the host's own stories may be heard by others. */
export const mayShare = (book: { fileType?: string | null; freeId?: string | null; ownWork?: boolean | null }) =>
  (book.fileType === "discover" && Boolean(book.freeId)) || (book.fileType === "story" && book.ownWork === true);

export const isCode = (code: unknown): code is string => typeof code === "string" && /^[\w-]{22}$/.test(code);

/** What a guest's player has to do. Small differences are left alone, because every jump can be heard. */
export function follow(mine: { seconds: number; playing: boolean }, host: { seconds: number; playing: boolean; age: number }, tolerance: number): { play: boolean; seek: number | null } {
  const away = host.age > AWAY_MS;
  const play = host.playing && !away;
  const target = host.seconds + (play ? host.age / 1000 : 0);
  const apart = Math.abs(mine.seconds - target);
  // A guest who starts or stops lands in the same place as the host.
  return { play, seek: !away && apart > (play && mine.playing ? tolerance : 1.5) ? target : null };
}

/** Null when it is not a position. */
export function cleanPosition(raw: unknown): Position | null {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Position, unknown>>;
  if (typeof p.chapterId !== "string" || !/^[a-f0-9]{24}$/.test(p.chapterId) || typeof p.playing !== "boolean") return null;
  if (!Number.isInteger(p.line) || (p.line as number) < 0 || typeof p.fraction !== "number" || !(p.fraction >= 0 && p.fraction <= 1)) return null;
  return { chapterId: p.chapterId, line: p.line as number, fraction: p.fraction, playing: p.playing };
}
/** Only back to an invitation, never to another website. */
export const safeNext = (next: unknown) => (typeof next === "string" && /^\/together\/[\w-]{22}$/.test(next) ? next : null);
