import { NextResponse } from "next/server";
import { handleUser, ownedBook } from "@/lib/http";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";

export function DELETE(_req: Request, { params }: { params: Promise<{ bookId: string }> }) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, (await params).bookId);
    await Chapter.deleteMany({ bookId: book._id });
    await Book.deleteOne({ _id: book._id });
    return NextResponse.json({ ok: true });
  });
}
