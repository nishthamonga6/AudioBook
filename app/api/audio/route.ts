import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { peopleOf } from "@/lib/full-cast";
import { fullCast, madeWith } from "@/lib/player/cast";
import { audioRoom, deleteAudio } from "@/lib/synced-audio";
import type { SyncedAudio } from "@/lib/types";
import { isSilent, MAX_RECORDINGS_MB } from "@/lib/upload-limit";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { User } from "@/models/User";

/** What the listener has synced. With ?for=chapterId, only the room there is for that chapter's recording. */
export function GET(req: Request) {
  return handleUser(async ({ userId }) => {
    const target = new URL(req.url).searchParams.get("for");
    if (target) {
      const { chapter } = await ownedChapter(userId, target);
      return NextResponse.json({ left: (await audioRoom(userId, { chapterId: chapter._id })).left });
    }
    const [room, user, books] = await Promise.all([
      audioRoom(userId),
      User.findById(userId).select("voice").lean(),
      Book.find({ userId }).select("title cast fullCast characters").sort({ createdAt: -1 }).lean(),
    ]);
    const chapters = await Chapter.find({ bookId: { $in: books.map((b) => b._id) }, "audio.make": { $exists: true } })
      .select("bookId chapterNumber title audio.size audio.seconds audio.made speakers")
      .sort({ chapterNumber: 1 })
      .lean();
    const out: SyncedAudio = {
      ...room,
      limit: MAX_RECORDINGS_MB * 1048576,
      books: books
        .map((b) => {
          const cast = fullCast(b.cast, user?.voice?.man, peopleOf(b));
          const own = chapters.filter((c) => c.bookId.toString() === b._id.toString());
          return {
            id: b._id.toString(),
            title: b.title,
            chapters: own.map((c) => ({ id: c._id.toString(), chapterNumber: c.chapterNumber, title: c.title, bytes: c.audio?.size ?? 0, outdated: isSilent(c.audio) || c.audio?.made !== madeWith(cast, c.speakers ?? []) })),
          };
        })
        .filter((b) => b.chapters.length),
    };
    return NextResponse.json(out);
  });
}

/** Deletes the recordings of these chapters. The chapters themselves stay. */
export function DELETE(req: Request) {
  return handleUser(async ({ userId }) => {
    const { chapters: wanted } = await readJson(req);
    if (!Array.isArray(wanted) || !wanted.length || wanted.length > 2000 || !wanted.every((id) => typeof id === "string" && isValidObjectId(id))) {
      throw new HttpError(400, "Pick what to delete first.");
    }
    const books = await Book.find({ userId }).distinct("_id");
    const mine = await Chapter.find({ _id: { $in: wanted }, bookId: { $in: books } }).distinct("_id");
    if (mine.length !== new Set(wanted).size) throw new HttpError(404, "Chapter not found.");
    await deleteAudio(userId, mine);
    return NextResponse.json({ ok: true });
  });
}
