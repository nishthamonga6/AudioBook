import { NextResponse } from "next/server";
import { handleUser, HttpError } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { MAX_PIECES, PIECE_BYTES } from "@/lib/upload-limit";
import { UploadPiece } from "@/models/UploadPiece";

export const maxDuration = 60;

/** Keeps one piece of a big file until /api/upload puts them together. Sending a piece twice is fine. */
export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const query = new URL(req.url).searchParams;
    const uploadId = query.get("id") ?? "";
    const index = Number(query.get("index") ?? NaN);
    if (!/^[\w-]{8,64}$/.test(uploadId) || !Number.isInteger(index) || index < 0 || index >= MAX_PIECES) {
      throw new HttpError(400, "That upload request was not valid.");
    }
    const tooBig = new HttpError(413, "That piece of the file is too big.");
    if (Number(req.headers.get("content-length") ?? 0) > PIECE_BYTES) throw tooBig;
    if (!(await allow(`piece:${userId}`, 300, 3600))) throw new HttpError(429, "That is a lot of uploading. Try again in an hour.");

    const data = Buffer.from(await req.arrayBuffer());
    if (!data.length) throw new HttpError(400, "That piece of the file was empty.");
    if (data.length > PIECE_BYTES) throw tooBig;

    // One big upload at a time per person, so unfinished ones cannot fill the database.
    if (index === 0) await UploadPiece.deleteMany({ userId, uploadId: { $ne: uploadId } });
    await UploadPiece.updateOne(
      { _id: `${userId}:${uploadId}:${index}` },
      { $set: { userId, uploadId, index, data, expiresAt: new Date(Date.now() + 3600_000) } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  });
}
