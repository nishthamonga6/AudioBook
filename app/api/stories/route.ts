import { NextResponse } from "next/server";
import { handleUser, HttpError, readJson } from "@/lib/http";
import { createBook } from "@/lib/new-book";
import { allow } from "@/lib/rate-limit";
import { readStory } from "@/lib/story-save";
import { Book } from "@/models/Book";

export const maxDuration = 60;

/** Makes a book out of a story written here. Like every book, only its owner can see it. */
export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const { title, chapters, ownWork } = readStory(await readJson(req));
    if (!(await allow(`story:${userId}`, 120, 3600))) throw new HttpError(429, "That is a lot of stories. Try again in an hour.");
    const id = await createBook(userId, { title, fileType: "story" }, chapters);
    if (ownWork) await Book.updateOne({ _id: id, userId }, { $set: { ownWork } });
    return NextResponse.json({ id }, { status: 201 });
  });
}
