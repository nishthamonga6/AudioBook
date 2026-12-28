import type { Metadata } from "next";
import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import { CastPage } from "@/components/CastPage";
import { Header } from "@/components/Header";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { choicesOf } from "@/lib/full-cast";
import { Book } from "@/models/Book";
import { User } from "@/models/User";

export const metadata: Metadata = { title: "Cast" };

export default async function Page({ params }: { params: Promise<{ "book-id": string }> }) {
  const { userId, name } = await requireSession();
  const id = (await params)["book-id"];
  await connectDb();
  const book = isValidObjectId(id) ? await Book.findOne({ _id: id, userId }).lean() : null;
  if (!book) notFound();
  const user = await User.findById(userId).select("voice").lean();
  return (
    <>
      <Header name={name} />
      <CastPage bookId={id} title={book.title} choices={choicesOf(book, user?.voice)} looked={Boolean(book.characters)} />
    </>
  );
}
