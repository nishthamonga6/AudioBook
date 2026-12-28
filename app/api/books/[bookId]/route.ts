import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { cleanSeries } from "@/lib/series";
import { AudioPiece } from "@/models/AudioPiece";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { Word } from "@/models/Definition";
import { Mark } from "@/models/Mark";

type Context = { params: Promise<{ bookId: string }> };

/** Puts the book in a series, or with null takes it out. */
export function PATCH(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    const { series } = await readJson(req);
    const clean = series === null ? { name: "", number: 0 } : cleanSeries(series);
    if (!clean) throw new HttpError(400, "A series needs a name and a number from 0 to 999.");
    await Book.updateOne({ _id: book._id, userId }, { $set: { series: clean } });
    return NextResponse.json({ series: clean.name ? clean : null });
  });
}

export function DELETE(_req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    await AudioPiece.deleteMany({ bookId: book._id, userId });
    await Mark.deleteMany({ bookId: book._id, userId });
    // Saved words stay on the list, without the sentence from this book.
    await Word.updateMany({ bookId: book._id, userId }, { $unset: { bookId: 1, chapterNumber: 1, line: 1, quote: 1 } });
    await Chapter.deleteMany({ bookId: book._id });
    await Book.deleteOne({ _id: book._id });
    return NextResponse.json({ ok: true });
  });
}
