import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { audioRoom, deleteAudio } from "@/lib/synced-audio";
import { FULL, MAX_AUDIO_PIECES, PIECE_BYTES } from "@/lib/upload-limit";
import { AudioPiece } from "@/models/AudioPiece";
import { Chapter } from "@/models/Chapter";

export const maxDuration = 60;
type Context = { params: Promise<{ chapterId: string }> };

function place(req: Request) {
  const query = new URL(req.url).searchParams;
  const make = query.get("make") ?? "";
  const index = Number(query.get("index") ?? NaN);
  if (!/^[\w-]{8,64}$/.test(make) || !Number.isInteger(index) || index < 0 || index >= MAX_AUDIO_PIECES) {
    throw new HttpError(400, "That recording request was not valid.");
  }
  return { make, index };
}

/** One part of the finished recording. A recording never changes, so the browser may keep it. */
export function GET(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { make, index } = place(req);
    const { chapter } = await ownedChapter(userId, (await params).chapterId);
    const piece =
      chapter.audio?.make === make && !chapter.narrationBlocked
        ? await AudioPiece.findOne({ _id: `${chapter._id}:${make}:${index}`, userId })
        : null;
    if (!piece) throw new HttpError(404, "This recording is no longer there. Reload the page.");
    return new NextResponse(new Uint8Array(piece.data), {
      headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=2592000, immutable" },
    });
  });
}

/** Takes one part of a recording made on the listener's computer. Sending a part twice is fine. */
export function POST(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { make, index } = place(req);
    if (Number(req.headers.get("content-length") ?? 0) > PIECE_BYTES) throw new HttpError(413, "That part is too big.");
    const { chapter } = await ownedChapter(userId, (await params).chapterId);
    if (chapter.narrationBlocked) throw new HttpError(403, "This chapter is not narrated.");
    if (!(await allow(`audio:${userId}`, 600, 3600))) throw new HttpError(429, "That is a lot of recordings. Try again in an hour.");
    const data = Buffer.from(await req.arrayBuffer());
    if (!data.length || data.length > PIECE_BYTES) throw new HttpError(400, "That part of the recording was not valid.");

    const { left } = await audioRoom(userId, { chapterId: chapter._id, make });
    if (data.length > left) throw new HttpError(413, FULL, "full");
    await AudioPiece.updateOne(
      { _id: `${chapter._id}:${make}:${index}` },
      { $set: { userId, bookId: chapter.bookId, chapterId: chapter._id, make, index, bytes: data.length, data, expiresAt: new Date(Date.now() + 6 * 3600_000) } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  });
}

/** Every part has arrived: from now on this is the chapter's recording. */
export function PUT(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { chapter } = await ownedChapter(userId, (await params).chapterId);
    const body = await readJson(req);
    const make = String(body.make ?? "");
    const made = typeof body.made === "string" && /^[\w-]{1,80}$/.test(body.made) ? body.made : undefined;
    const seconds = Number(body.seconds);
    const cues = Array.isArray(body.cues) ? body.cues.map(Number) : [];
    const lines = chapter.analyzedSegments.length;
    const rising = cues.every((c, i) => Number.isFinite(c) && c >= 0 && c <= seconds && (i === 0 || c >= cues[i - 1]));
    if (chapter.narrationBlocked || !(seconds > 0) || cues.length !== lines || !lines || !rising) {
      throw new HttpError(400, "That recording does not fit this chapter.");
    }
    const parts = await AudioPiece.find({ chapterId: chapter._id, userId, make }, "index bytes").sort({ index: 1 }).lean();
    const size = parts.reduce((n, p) => n + p.bytes, 0);
    if (!parts.length || parts.some((p, i) => p.index !== i) || size !== Number(body.size)) {
      throw new HttpError(409, "Part of the recording did not arrive. Please make it again.");
    }
    await AudioPiece.updateMany({ chapterId: chapter._id, userId, make }, { $unset: { expiresAt: 1 } });
    await Chapter.updateOne({ _id: chapter._id }, { $set: { audio: { make, pieces: parts.length, size, seconds, cues, made } }, $unset: { audioOff: 1 } });
    await AudioPiece.deleteMany({ chapterId: chapter._id, userId, make: { $ne: make } });
    return NextResponse.json({ ok: true });
  });
}

export function DELETE(_req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { chapter } = await ownedChapter(userId, (await params).chapterId);
    await deleteAudio(userId, [chapter._id]);
    return NextResponse.json({ ok: true });
  });
}
