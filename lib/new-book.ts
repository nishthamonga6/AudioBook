import "server-only";
import mongoose from "mongoose";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { User } from "@/models/User";
import { topMoods } from "./analysis";
import { analyzeWithRules } from "./analysis/rules";
import { toUnits } from "./analysis/units";
import { settleCharacters } from "./full-cast";
import { HttpError } from "./http";
import { countWords } from "./parsers/structure";
import { fullCast } from "./player/cast";
import { settleTellers } from "./tellers";
import type { FileType, Mood, ParsedChapter } from "./types";
import { DATABASE_STOP_MB } from "./upload-limit";

interface About {
  title: string;
  fileType: FileType;
  author?: string;
  freeId?: string;
  mood?: Mood;
}
export const chapterRows = (bookId: mongoose.Types.ObjectId, chapters: ParsedChapter[]) =>
  chapters.map((c, i) => ({ bookId, chapterNumber: i + 1, title: c.title.slice(0, 200), rawText: c.text, wordCount: countWords(c.text) }));

/** Puts a book in somebody's library, whole or not at all. */
export async function createBook(userId: string, { mood, ...about }: About, chapters: ParsedChapter[]): Promise<string> {
  const db = await mongoose.connection.db!.stats();
  if (db.dataSize + db.indexSize > DATABASE_STOP_MB * 1048576) throw new HttpError(507, "VoxBook's free storage is full right now, so no book can be added.");
  // First guess at the mood from the opening; the AI pass refines it chapter by chapter.
  const sample = chapters.slice(0, 5).map((c) => c.text).join("\n\n").slice(0, 60_000);
  await Chapter.init();
  const book = await Book.create({ userId, ...about, moodTags: mood ? [mood] : topMoods(analyzeWithRules(toUnits(sample))), totalChapters: chapters.length, fullCast: true });
  try {
    await Chapter.insertMany(chapterRows(book._id, chapters));
    await settleTellers(book._id);
    await settleCharacters(book._id, fullCast(null, (await User.findById(userId).select("voice").lean())?.voice?.man));
  } catch (err) {
    await Chapter.deleteMany({ bookId: book._id });
    await Book.deleteOne({ _id: book._id });
    throw err;
  }
  return book._id.toString();
}
