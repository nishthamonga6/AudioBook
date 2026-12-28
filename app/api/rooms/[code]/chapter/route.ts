import { NextResponse } from "next/server";
import { isMature } from "@/lib/analysis/rules";
import { toChapterData } from "@/lib/chapter-data";
import { handleUser, HttpError } from "@/lib/http";
import { openRoom, roomChapter } from "@/lib/rooms";
import type { ChapterData } from "@/lib/types";
import { User } from "@/models/User";

/** A chapter for somebody in the room. The host's notes and place in the book stay with the host. */
export function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handleUser(async ({ userId }) => {
    const { room, book } = await openRoom(userId, (await params).code);
    const chapter = await roomChapter(room, new URL(req.url).searchParams.get("id"));
    const nothing: ChapterData = { id: chapter._id.toString(), rawText: "", lastPositionSeconds: 0, segments: [], score: [], blocked: false, audio: null, source: null, version: "0" };
    if (chapter.narrationBlocked) return NextResponse.json({ ...nothing, blocked: true, source: "llm" } satisfies ChapterData);
    if (book.fileType !== "discover" && isMature(chapter.rawText) && !(await User.findById(userId).select("mature").lean())?.mature) {
      return NextResponse.json({ ...nothing, ask: true } satisfies ChapterData);
    }
    // The host's own page checks and prepares a chapter first. Until then nobody else gets it.
    if (!chapter.analyzedAt) throw new HttpError(425, "The host is still opening this chapter.", "wait");
    return NextResponse.json({ ...toChapterData(chapter, book), rawText: "", lastPositionSeconds: 0 });
  });
}
