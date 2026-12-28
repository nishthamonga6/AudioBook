import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { define } from "@/lib/dictionary";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { lookupForm, type SavedWord } from "@/lib/words";
import { Book } from "@/models/Book";
import { Word } from "@/models/Definition";

const MAX_WORDS = 3000;

/** The reader's own word list, newest first. */
export function GET() {
  return handleUser(async ({ userId }) => {
    const words = await Word.find({ userId }).sort({ createdAt: -1 }).lean();
    const books = await Book.find({ userId, _id: { $in: [...new Set(words.flatMap((w) => (w.bookId ? [w.bookId] : [])))] } }).select("title").lean();
    const titles = new Map(books.map((b) => [b._id.toString(), b.title]));
    const out: SavedWord[] = words.map(({ _id, word, meanings, bookId, chapterNumber, line, quote }) => {
      const title = bookId && titles.get(bookId.toString());
      return {
        id: _id.toString(),
        word,
        meanings: meanings.map((m) => ({ part: m.part ?? "", text: m.text ?? "", example: m.example ?? undefined })),
        ...(title && chapterNumber != null && line != null && quote ? { from: { bookId: bookId.toString(), title, chapterNumber, line, quote } } : {}),
      };
    });
    return NextResponse.json({ words: out });
  });
}

/** Puts a word on it. The sentence comes from the book itself, never from the browser. */
export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const body = await readJson(req);
    const word = lookupForm(body.word);
    if (!word) throw new HttpError(400, "That is not a word the dictionary can look up.");
    if (!(await allow(`words:${userId}`, 300, 3600))) throw new HttpError(429, "That is a lot of words. Try again in an hour.");
    const { chapter } = await ownedChapter(userId, body.chapterId);
    const line = Number(body.line);
    const quote = !chapter.narrationBlocked && Number.isInteger(line) ? chapter.analyzedSegments[line]?.text : undefined;
    if (!quote) throw new HttpError(400, "That sentence is not in this chapter.");
    const found = await define(word);
    if (!found) throw new HttpError(404, "The dictionary does not know this word. It may be a name.", "unknown");
    const key = { userId, word: found.word };
    if (!(await Word.exists(key)) && (await Word.countDocuments({ userId })) >= MAX_WORDS) throw new HttpError(400, `Your list can hold ${MAX_WORDS} words. Remove some first.`);
    const saved = await Word.findOneAndUpdate(key, { $set: { meanings: found.meanings, bookId: chapter.bookId, chapterNumber: chapter.chapterNumber, line, quote } }, { upsert: true, returnDocument: "after" }).lean();
    return NextResponse.json({ id: saved!._id.toString() }, { status: 201 });
  });
}

export function DELETE(req: Request) {
  return handleUser(async ({ userId }) => {
    const { id } = await readJson(req);
    const gone = isValidObjectId(id) ? await Word.deleteOne({ _id: String(id), userId }) : null;
    if (!gone?.deletedCount) throw new HttpError(404, "That word is not on your list.");
    return NextResponse.json({ ok: true });
  });
}
