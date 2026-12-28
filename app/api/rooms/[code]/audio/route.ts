import { NextResponse } from "next/server";
import { isMature } from "@/lib/analysis/rules";
import { handleUser, HttpError } from "@/lib/http";
import { openRoom, roomChapter } from "@/lib/rooms";
import { MAX_AUDIO_PIECES } from "@/lib/upload-limit";
import { AudioPiece } from "@/models/AudioPiece";
import { User } from "@/models/User";

export const maxDuration = 60;

/** One part of the host's recording, for somebody in the room. */
export function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handleUser(async ({ userId }) => {
    const { room, book } = await openRoom(userId, (await params).code);
    const query = new URL(req.url).searchParams;
    const chapter = await roomChapter(room, query.get("chapter"));
    const make = query.get("make");
    const index = Number(query.get("index") ?? NaN);
    const allowed = !chapter.narrationBlocked && (book.fileType === "discover" || !isMature(chapter.rawText) || (await User.findById(userId).select("mature").lean())?.mature);
    const piece =
      allowed && make && chapter.audio?.make === make && Number.isInteger(index) && index >= 0 && index < MAX_AUDIO_PIECES
        ? await AudioPiece.findOne({ _id: `${chapter._id}:${make}:${index}`, userId: room.hostId.toString() })
        : null;
    if (!piece) throw new HttpError(404, "This recording is no longer there.");
    // Not kept by the browser: when the room is closed, it is over.
    return new NextResponse(new Uint8Array(piece.data), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" } });
  });
}
