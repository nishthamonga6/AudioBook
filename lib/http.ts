import "server-only";
import { NextResponse } from "next/server";
import { isValidObjectId, type Types } from "mongoose";
import { connectDb } from "./db";
import { getSession } from "./auth";
import type { Session } from "./session";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Runs a handler with the database connected and turns every failure into clean JSON. */
export async function handle(fn: () => Promise<Response>) {
  try {
    await connectDb();
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error(err);
    return NextResponse.json({ error: "Something broke on our side. Try again in a moment." }, { status: 500 });
  }
}

/** Same as handle, for signed-in users only. */
export function handleUser(fn: (session: Session) => Promise<Response>) {
  return handle(async () => {
    const session = await getSession();
    if (!session) throw new HttpError(401, "Please log in again.");
    return fn(session);
  });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") throw new HttpError(400, "That request was not valid JSON.");
  return body;
}

export async function ownedBook(userId: string, bookId: unknown) {
  const book = isValidObjectId(bookId) ? await Book.findOne({ _id: String(bookId), userId }).lean() : null;
  if (!book) throw new HttpError(404, "Book not found.");
  return book;
}

export async function ownedChapter(userId: string, chapterId: unknown) {
  const chapter = isValidObjectId(chapterId) ? await Chapter.findById(String(chapterId)).lean() : null;
  if (!chapter) throw new HttpError(404, "Chapter not found.");
  const book = await ownedBook(userId, (chapter.bookId as Types.ObjectId).toString());
  return { chapter, book };
}
