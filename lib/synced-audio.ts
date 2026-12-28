import "server-only";
import mongoose, { type Types } from "mongoose";
import { AudioPiece } from "@/models/AudioPiece";
import { Chapter } from "@/models/Chapter";
import { roomLeft } from "./upload-limit";

/** Room for one more recording. The one it replaces does not count, because it is deleted at the end. */
export async function audioRoom(userId: string, replacing?: { chapterId: Types.ObjectId; make?: string }) {
  const [rows, db] = await Promise.all([
    AudioPiece.aggregate<{ _id: boolean; bytes: number }>([
      { $match: { userId } },
      {
        $group: {
          _id: replacing ? { $and: [{ $eq: ["$chapterId", replacing.chapterId] }, { $ne: ["$make", replacing.make ?? ""] }] } : { $literal: false },
          bytes: { $sum: "$bytes" },
        },
      },
    ]),
    mongoose.connection.db!.stats(),
  ]);
  const replaced = rows.find((r) => r._id)?.bytes ?? 0;
  const mine = rows.find((r) => !r._id)?.bytes ?? 0;
  return { used: mine + replaced, left: roomLeft({ mine, all: db.dataSize + db.indexSize - replaced }) };
}

/** Deletes recordings and remembers that, so a computer does not make them again by itself. Check the owner first. */
export async function deleteAudio(userId: string, chapterIds: Types.ObjectId[]) {
  await Chapter.updateMany({ _id: { $in: chapterIds } }, { $unset: { audio: 1 }, $set: { audioOff: true } });
  await AudioPiece.deleteMany({ chapterId: { $in: chapterIds }, userId });
}
