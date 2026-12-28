import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { cleanSeries } from "@/lib/series";
import { AudioPiece } from "@/models/AudioPiece";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { Word } from "@/models/Definition";
import { Room } from "@/models/Room";
import { SmartAnswer } from "@/models/SmartAnswer";
import { Mark } from "@/models/Mark";

type Context = { params: Promise<{ bookId: string }> };

/** Puts the book in a series, or remembers where somebody fell asleep. Null takes either away. */
export function PATCH(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    const { series, asleep } = await readJson(req);
    if (asleep !== undefined) {
      const { chapterId, seconds } = (asleep ?? {}) as { chapterId?: unknown; seconds?: unknown };
      const place = asleep !== null && isValidObjectId(chapterId) && typeof seconds === "number" && seconds >= 0 && (await Chapter.exists({ _id: String(chapterId), bookId: book._id })) ? { chapterId: String(chapterId), seconds } : null;
      if (asleep !== null && !place) throw new HttpError(400, "That place is not in this book.");
      await Book.updateOne({ _id: book._id, userId }, place ? { $set: { asleep: place } } : { $unset: { asleep: 1 } });
      return NextResponse.json({ ok: true });
    }
    const clean = series === null ? { name: "", number: 0 } : cleanSeries(series);
    if (!clean) throw new HttpError(400, "A series needs a name and a number from 0 to 999.");
    await Book.updateOne({ _id: book._id, userId }, { $set: { series: clean } });
    return NextResponse.json({ series: clean.name ? clean : null });
  });
}

export function DELETE(_req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    await Room.deleteMany({ bookId: book._id });
    await SmartAnswer.deleteMany({ bookId: book._id, userId });
    await AudioPiece.deleteMany({ bookId: book._id, userId });
    await Mark.deleteMany({ bookId: book._id, userId });
    // Saved words stay on the list, without the sentence from this book.
    await Word.updateMany({ bookId: book._id, userId }, { $unset: { bookId: 1, chapterNumber: 1, line: 1, quote: 1 } });
    await Chapter.deleteMany({ bookId: book._id });
    await Book.deleteOne({ _id: book._id });
    return NextResponse.json({ ok: true });
  });
}
