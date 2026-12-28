import "server-only";
import type { Types } from "mongoose";
import { AudioPiece } from "@/models/AudioPiece";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { Word } from "@/models/Definition";
import { SmartAnswer } from "@/models/SmartAnswer";
import { Mark } from "@/models/Mark";
import { User } from "@/models/User";
import { toUnits } from "./analysis/units";
import { settleCharacters } from "./full-cast";
import { HttpError } from "./http";
import { chapterRows } from "./new-book";
import { fullCast } from "./player/cast";
import { MAX_STORY_CHARS, MAX_STORY_TITLE, matchChapters, moveLines, parseStory } from "./story";
import { settleTellers } from "./tellers";
import type { ParsedChapter } from "./types";

const MAX_CHAPTERS = 300;
/** Checks what the writer sent. */
export function readStory(body: Record<string, unknown>) {
  const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  const text = typeof body.text === "string" ? body.text : "";
  if (!title || title.length > MAX_STORY_TITLE) throw new HttpError(400, "Give your story a title first.");
  if (text.length > MAX_STORY_CHARS) throw new HttpError(413, `A story can have ${MAX_STORY_CHARS.toLocaleString("en-US")} characters at most.`);
  const chapters = parseStory(text);
  if (!chapters.length) throw new HttpError(400, "Write something first.");
  if (chapters.length > MAX_CHAPTERS) throw new HttpError(400, `A story can have ${MAX_CHAPTERS} chapters at most.`);
  return { title, chapters, ownWork: body.ownWork === true };
}

// Everything that was worked out from the old text.
const STALE = { analysisSource: 1, analyzedAt: 1, rulesVersion: 1, labelVersion: 1, teller: 1, tellerGroup: 1, speakers: 1, audio: 1, audioOff: 1, aiRefused: 1 } as const;

/** Puts a new version of a story in place. Chapters that did not change keep their recording, notes and place. */
export async function updateStory(userId: string, book: { _id: Types.ObjectId; cast?: unknown }, title: string, chapters: ParsedChapter[], ownWork: boolean) {
  const old = await Chapter.find({ bookId: book._id }).select("title rawText").sort({ chapterNumber: 1 }).lean();
  const rows = chapterRows(book._id, chapters);
  const match = matchChapters(old.map((c) => ({ title: c.title, text: c.rawText })), rows.map((r) => ({ title: r.title, text: r.rawText })));

  // Two chapters never have the same number, not even for a moment.
  await Chapter.updateMany({ bookId: book._id }, { $inc: { chapterNumber: 100_000 } });
  for (const [i, { from, same }] of match.entries()) {
    if (from === null) continue;
    const { chapterNumber, title: name, rawText, wordCount } = rows[i];
    const chapterId = old[from]._id;
    if (same) {
      await Chapter.updateOne({ _id: chapterId }, { $set: { chapterNumber, title: name } });
      continue;
    }
    await Chapter.updateOne({ _id: chapterId }, { $set: { chapterNumber, title: name, rawText, wordCount, analyzedSegments: [], narrationBlocked: false }, $unset: STALE });
    await AudioPiece.deleteMany({ chapterId, userId });
    const marks = await Mark.find({ chapterId, userId }).select("line quote").lean();
    const lines = moveLines(marks, toUnits(rawText).map((u) => u.text));
    if (marks.length) {
      await Mark.updateMany({ chapterId, userId }, { $inc: { line: 1_000_000 } });
      await Mark.bulkWrite(marks.map((m, k) => ({ updateOne: { filter: { _id: m._id }, update: { $set: { line: lines[k] } } } })));
    }
  }
  const kept = new Set(match.map((m) => m.from));
  const gone = old.filter((_, k) => !kept.has(k)).map((c) => c._id);
  await Chapter.insertMany(rows.filter((_, i) => match[i].from === null));
  if (gone.length) {
    await AudioPiece.deleteMany({ chapterId: { $in: gone }, userId });
    await Mark.deleteMany({ chapterId: { $in: gone }, userId });
    await Chapter.deleteMany({ _id: { $in: gone } });
  }
  // A saved word may point at a line that moved; the word itself stays.
  await SmartAnswer.deleteMany({ bookId: book._id, userId });
  await Word.updateMany({ bookId: book._id, userId }, { $unset: { bookId: 1, chapterNumber: 1, line: 1, quote: 1 } });
  await Book.updateOne({ _id: book._id, userId }, { $set: { title, ownWork, totalChapters: rows.length } });
  await settleTellers(book._id);
  await settleCharacters(book._id, fullCast(book.cast, (await User.findById(userId).select("voice").lean())?.voice?.man));
}
