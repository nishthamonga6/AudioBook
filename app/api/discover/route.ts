import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import { freeBook } from "@/lib/discover";
import { handleUser, HttpError, readJson } from "@/lib/http";
import { createBook } from "@/lib/new-book";
import { allow } from "@/lib/rate-limit";
import type { ParsedChapter } from "@/lib/types";
import { Book } from "@/models/Book";

export const maxDuration = 60;

/** Adds one of the free books to the listener's library. Twice gives the same copy. */
export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const free = freeBook((await readJson(req)).id);
    if (!free) throw new HttpError(404, "That book is not on the Discover page.");
    const mine = await Book.findOne({ userId, freeId: free.id }).select("_id").lean();
    if (mine) return NextResponse.json({ id: mine._id.toString() });
    if (!(await allow(`discover:${userId}`, 60, 3600))) throw new HttpError(429, "That is a lot of books. Try again in an hour.");
    const file = await readFile(join(process.cwd(), "data", "discover", `${free.id}.json.gz`));
    const chapters = JSON.parse(gunzipSync(file).toString("utf8")) as ParsedChapter[];
    const id = await createBook(userId, { title: free.title, author: free.author, fileType: "discover", freeId: free.id, mood: free.mood }, chapters);
    return NextResponse.json({ id }, { status: 201 });
  });
}
