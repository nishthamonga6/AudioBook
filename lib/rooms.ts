import "server-only";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { Room } from "@/models/Room";
import { HttpError } from "./http";
import { AWAY_MS, isCode, mayShare, type RoomState } from "./together";

export const ROOM_HOURS = 6;
export const later = () => new Date(Date.now() + ROOM_HOURS * 3_600_000);
const CLOSED = "This room is closed. Ask your friend for a new link.";

/** The room behind an invitation, for anybody who is logged in and has the code. Checked again on every request. */
export async function openRoom(userId: string, code: unknown) {
  const room = isCode(code) ? await Room.findOne({ _id: code, expiresAt: { $gt: new Date() } }).lean() : null;
  if (!room) throw new HttpError(404, CLOSED, "closed");
  const book = await Book.findOne({ _id: room.bookId, userId: room.hostId }).lean();
  // The host may have taken back that the story is their own.
  if (!book || !mayShare(book)) throw new HttpError(404, CLOSED, "closed");
  return { room, book, host: room.hostId.toString() === userId };
}
type OpenRoom = Awaited<ReturnType<typeof openRoom>>["room"];

/** A chapter of the book this room is about, and no other. */
export async function roomChapter(room: OpenRoom, chapterId: unknown) {
  const chapter = typeof chapterId === "string" && /^[a-f0-9]{24}$/.test(chapterId) ? await Chapter.findOne({ _id: chapterId, bookId: room.bookId }).lean() : null;
  if (!chapter) throw new HttpError(404, "That chapter is not in this book.");
  return chapter;
}

const here = (p: { seenAt?: Date | null }) => Date.now() - (p.seenAt?.getTime() ?? 0) < AWAY_MS;
// lean() gives a Map field as a plain object.
export const peopleIn = (room: OpenRoom) => Object.entries((room.people ?? {}) as unknown as Record<string, { name?: string | null; seenAt?: Date | null }>).filter(([, p]) => here(p));

export function roomState(room: OpenRoom, userId: string): RoomState {
  const { chapterId, line, fraction, playing } = room.position;
  return {
    position: { chapterId: chapterId!.toString(), line: line ?? 0, fraction: fraction ?? 0, playing: playing ?? false },
    age: Math.max(0, Date.now() - room.beatAt.getTime()),
    people: peopleIn(room).map(([id, p]) => ({ name: p.name ?? "", host: id === room.hostId.toString(), me: id === userId })),
    reactions: room.reactions.map((r) => ({ id: r._id!, emoji: r.emoji ?? "", name: r.name ?? "" })),
  };
}
