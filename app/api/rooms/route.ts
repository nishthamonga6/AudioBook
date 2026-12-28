import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { later } from "@/lib/rooms";
import { cleanPosition, mayShare } from "@/lib/together";
import { Chapter } from "@/models/Chapter";
import { Room } from "@/models/Room";

/** Opens a room for a free book or a story the host wrote. Somebody hosts one room at a time. */
export function POST(req: Request) {
  return handleUser(async ({ userId, name }) => {
    const body = await readJson(req);
    const book = await ownedBook(userId, body.bookId);
    if (!mayShare(book)) throw new HttpError(403, "Only free books and stories you wrote can be heard together. Your uploads stay private.", "private");
    const position = cleanPosition({ line: 0, fraction: 0, playing: false, chapterId: body.chapterId });
    if (!position || !(await Chapter.exists({ _id: position.chapterId, bookId: book._id }))) throw new HttpError(400, "That chapter is not in this book.");
    if (!(await allow(`room:${userId}`, 30, 3600))) throw new HttpError(429, "That is a lot of rooms. Try again in an hour.");
    await Room.deleteMany({ hostId: userId });
    const code = randomBytes(16).toString("base64url");
    await Room.create({ _id: code, hostId: userId, bookId: book._id, position, beatAt: new Date(), people: { [userId]: { name, seenAt: new Date() } }, expiresAt: later() });
    return NextResponse.json({ code }, { status: 201 });
  });
}
