import "server-only";
import { Types } from "mongoose";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { connectDb } from "./db";
import { FREE_BOOKS, minutesOf, sizeOf } from "./discover";
import type { Candidate } from "./pick";
import { seriesOf } from "./series";
import { minutesFor, roughSeconds } from "./timeline";
import type { Mood, ShelfBook } from "./types";

interface ChapterSummary {
  n: number;
  title: string;
  done: boolean;
  at: number;
  words: number;
}
export interface UpNext {
  bookId: string;
  chapterNumber: number;
  chapterTitle: string;
  excerpt: string;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim() + (s.length >= 260 ? "…" : "");

export async function loadShelf(userId: string): Promise<{ books: ShelfBook[]; next: UpNext | null }> {
  await connectDb();
  const rows = await Book.aggregate([
    { $match: { userId: new Types.ObjectId(userId) } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "chapters",
        localField: "_id",
        foreignField: "bookId",
        pipeline: [
          { $sort: { chapterNumber: 1 } },
          {
            $project: {
              _id: 0,
              n: "$chapterNumber",
              title: 1,
              done: "$isCompleted",
              at: "$lastPositionSeconds",
              words: "$wordCount",
            },
          },
        ],
        as: "chapters",
      },
    },
  ]);

  const books: ShelfBook[] = rows.map((b) => {
    const chapters = b.chapters as ChapterSummary[];
    const completed = chapters.filter((c) => c.done).length;
    const words = chapters.reduce((n, c) => n + c.words, 0) || 1;
    const heard = chapters.reduce(
      (n, c) => n + (c.done ? c.words : Math.min(0.99, c.at / Math.max(1, roughSeconds(c.words))) * c.words),
      0,
    );
    const finished = chapters.length > 0 && completed === chapters.length;
    return {
      id: b._id.toString(),
      title: b.title,
      fileType: b.fileType,
      moodTags: b.moodTags,
      totalChapters: b.totalChapters,
      completedChapters: completed,
      progress: finished ? 1 : heard / words,
      status: finished ? "finished" : heard > 0 ? "listening" : "new",
      createdAt: b.createdAt.toISOString(),
      series: seriesOf(b),
    };
  });

  // The big card at the top: a book in progress, or else the newest unread one.
  const pick = books.find((b) => b.status === "listening") ?? books.find((b) => b.status === "new");
  if (!pick) return { books, next: null };
  const row = rows.find((r) => r._id.toString() === pick.id);
  const list = row.chapters as ChapterSummary[];
  const chapter = list.find((c) => !c.done && c.at > 0) ?? list.find((c) => !c.done);
  if (!chapter) return { books, next: null };
  const [text] = await Book.aggregate([
    { $match: { _id: row._id } },
    {
      $lookup: {
        from: "chapters",
        localField: "_id",
        foreignField: "bookId",
        pipeline: [
          { $match: { chapterNumber: chapter.n } },
          { $project: { _id: 0, text: { $substrCP: ["$rawText", 0, 260] } } },
        ],
        as: "c",
      },
    },
    { $project: { text: { $first: "$c.text" } } },
  ]);
  return {
    books,
    next: { bookId: pick.id, chapterNumber: chapter.n, chapterTitle: chapter.title, excerpt: tidy(text?.text ?? "") },
  };
}

/** Everything the mood picker can suggest: unfinished books of this listener, and free books they do not have yet. */
export async function loadCandidates(userId: string): Promise<Candidate[]> {
  await connectDb();
  const books = await Book.find({ userId }).select("title author moodTags freeId").lean();
  const chapters = await Chapter.find({ bookId: { $in: books.map((b) => b._id) }, narrationBlocked: { $ne: true } })
    .select("bookId chapterNumber isCompleted lastPositionSeconds wordCount")
    .sort({ chapterNumber: 1 })
    .lean();
  const mine = books.map((b): Candidate => {
    const all = chapters.filter((c) => c.bookId.equals(b._id));
    const rest = all.filter((c) => !c.isCompleted);
    const id = b._id.toString();
    return {
      key: id,
      title: b.title,
      author: b.author ?? undefined,
      moods: b.moodTags as Mood[],
      from: "library",
      bookId: id,
      started: rest.length < all.length || rest.some((c) => c.lastPositionSeconds > 0),
      // What was heard of a chapter does not count any more.
      left: rest.map((c) => ({ number: c.chapterNumber, minutes: Math.max(1, minutesFor(c.wordCount) - Math.floor(c.lastPositionSeconds / 60)) })),
    };
  });
  const free = FREE_BOOKS.filter((f) => !books.some((b) => b.freeId === f.id)).map((f): Candidate => {
    const { chapters: count } = sizeOf(f.id);
    const minutes = Math.max(1, Math.round(minutesOf(f.id) / count));
    return { key: f.id, title: f.title, author: f.author, moods: [f.mood], from: "discover", freeId: f.id, started: false, left: Array.from({ length: count }, (_, i) => ({ number: i + 1, minutes })) };
  });
  return [...mine, ...free];
}
