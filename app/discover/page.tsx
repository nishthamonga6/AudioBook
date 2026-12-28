import type { Metadata } from "next";
import { Discover } from "@/components/Discover";
import { Header } from "@/components/Header";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Book } from "@/models/Book";

export const metadata: Metadata = { title: "Discover" };

export default async function DiscoverPage() {
  const { userId, name } = await requireSession();
  await connectDb();
  const books = await Book.find({ userId }).select("freeId").lean();
  const mine = Object.fromEntries(books.flatMap((b) => (b.freeId ? [[b.freeId, b._id.toString()]] : [])));
  return (
    <>
      <Header name={name} />
      <Discover mine={mine} fresh={!books.length} />
    </>
  );
}
