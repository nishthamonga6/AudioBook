import type { Metadata } from "next";
import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Notes } from "@/components/Notes";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Book } from "@/models/Book";

export const metadata: Metadata = { title: "Notes" };

export default async function NotesPage({ params }: { params: Promise<{ "book-id": string }> }) {
  const { userId, name } = await requireSession();
  const id = (await params)["book-id"];
  await connectDb();
  const book = isValidObjectId(id) ? await Book.findOne({ _id: id, userId }).select("title").lean() : null;
  if (!book) notFound();
  return (
    <>
      <Header name={name} />
      <Notes bookId={id} title={book.title} />
    </>
  );
}
