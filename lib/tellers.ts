import "server-only";
import type { Types } from "mongoose";
import { findTellers, TELLER_VERSION } from "./analysis/teller";
import type { Teller } from "./types";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";

/** Works out who tells each chapter from the whole book. Done once per book, without AI. */
export async function settleTellers(bookId: Types.ObjectId) {
  const chapters = await Chapter.find({ bookId }, "title rawText").sort({ chapterNumber: 1 }).lean();
  const found = findTellers(chapters);
  await Chapter.bulkWrite(
    chapters.map((c, i) => ({
      updateOne: {
        filter: { _id: c._id },
        update: { $set: { tellerGroup: found[i].group, ...(found[i].teller ? { teller: found[i].teller } : {}) } },
      },
    })),
  );
  await Book.updateOne({ _id: bookId }, { $set: { tellerVersion: TELLER_VERSION } });
}

/** Keeps the AI's answer for this chapter and every other one told by the same person. */
export const saveTeller = (chapter: { _id: Types.ObjectId; bookId: Types.ObjectId; tellerGroup?: string | null }, teller: Teller) =>
  Chapter.updateMany(
    chapter.tellerGroup ? { bookId: chapter.bookId, tellerGroup: chapter.tellerGroup } : { _id: chapter._id },
    { $set: { teller } },
  );
