import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedBook, ownedChapter, readJson } from "@/lib/http";
import { isBlank, MARK_COLORS, MAX_NOTE, type MarkColor, type MarkData } from "@/lib/marks";
import { allow } from "@/lib/rate-limit";
import { Chapter } from "@/models/Chapter";
import { Mark } from "@/models/Mark";

const MAX_PER_BOOK = 3000;

/** Everything the reader marked in one book. */
export function GET(req: Request) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, new URL(req.url).searchParams.get("book"));
    const [marks, chapters] = await Promise.all([
      Mark.find({ userId, bookId: book._id }).lean(),
      Chapter.find({ bookId: book._id }).select("chapterNumber title narrationBlocked").lean(),
    ]);
    const known = new Map(chapters.filter((c) => !c.narrationBlocked).map((c) => [c._id.toString(), c]));
    const out: MarkData[] = marks.flatMap((m) => {
      const chapter = known.get(m.chapterId.toString());
      if (!chapter) return [];
      const { line, quote, bookmarked, note } = m;
      return [{ chapterId: chapter._id.toString(), chapterNumber: chapter.chapterNumber, chapterTitle: chapter.title, line, quote, bookmarked, note, color: (m.color ?? null) as MarkColor | null }];
    });
    return NextResponse.json({ marks: out });
  });
}

/** Sets what is on one sentence. Nothing left on it means the mark is deleted. */
export function PUT(req: Request) {
  return handleUser(async ({ userId }) => {
    const body = await readJson(req);
    const { chapter } = await ownedChapter(userId, body.chapterId);
    const line = Number(body.line);
    // The words come from the book itself, never from the browser.
    const quote = !chapter.narrationBlocked && Number.isInteger(line) ? chapter.analyzedSegments[line]?.text : undefined;
    if (!quote) throw new HttpError(400, "That sentence is not in this chapter.");
    const color = body.color ?? null;
    if (color !== null && !MARK_COLORS.includes(color as MarkColor)) throw new HttpError(400, "That colour does not exist.");
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > MAX_NOTE) throw new HttpError(400, `A note can have ${MAX_NOTE} characters at most.`);
    const state = { bookmarked: body.bookmarked === true, color: color as MarkColor | null, note };
    if (!(await allow(`marks:${userId}`, 2000, 3600))) throw new HttpError(429, "That is a lot of notes. Try again in an hour.");

    const key = { userId, chapterId: chapter._id, line };
    if (isBlank(state)) {
      await Mark.deleteOne(key);
      return NextResponse.json({ ok: true });
    }
    if (!(await Mark.exists(key)) && (await Mark.countDocuments({ userId, bookId: chapter.bookId })) >= MAX_PER_BOOK) {
      throw new HttpError(400, `A book can hold ${MAX_PER_BOOK} notes. Remove some first.`);
    }
    await Mark.updateOne(key, { $set: { ...state, quote, bookId: chapter.bookId } }, { upsert: true, runValidators: true });
    return NextResponse.json({ ok: true });
  });
}
