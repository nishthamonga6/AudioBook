import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { Chapter } from "@/models/Chapter";

type Context = { params: Promise<{ chapterId: string }> };

/** Saves the listening position and the completed mark. */
export function PATCH(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { chapter } = await ownedChapter(userId, (await params).chapterId);
    const body = await readJson(req);
    const update: { lastPositionSeconds?: number; isCompleted?: boolean } = {};
    if (typeof body.lastPositionSeconds === "number" && Number.isFinite(body.lastPositionSeconds)) {
      update.lastPositionSeconds = Math.max(0, body.lastPositionSeconds);
    }
    if (typeof body.isCompleted === "boolean") update.isCompleted = body.isCompleted;
    if (!Object.keys(update).length) throw new HttpError(400, "Nothing to save.");
    await Chapter.updateOne({ _id: chapter._id }, { $set: update });
    return NextResponse.json({ ok: true });
  });
}
