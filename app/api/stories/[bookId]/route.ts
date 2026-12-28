import { NextResponse } from "next/server";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { readStory, updateStory } from "@/lib/story-save";

export const maxDuration = 60;

/** Saves a new version of a story. Uploaded books cannot be changed. */
export function PUT(req: Request, { params }: { params: Promise<{ bookId: string }> }) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    if (book.fileType !== "story") throw new HttpError(403, "Only stories written here can be edited.");
    const { title, chapters, ownWork } = readStory(await readJson(req));
    if (!(await allow(`story:${userId}`, 120, 3600))) throw new HttpError(429, "That is a lot of changes. Try again in an hour.");
    await updateStory(userId, book, title, chapters, ownWork);
    return NextResponse.json({ id: book._id.toString() });
  });
}
