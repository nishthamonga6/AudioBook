import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Shelf } from "@/components/Shelf";
import { requireSession } from "@/lib/auth";
import { loadShelf } from "@/lib/shelf";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const { userId, name } = await requireSession();
  const { books, next } = await loadShelf(userId);
  return (
    <>
      <Header name={name} />
      <Shelf userId={userId} books={books} next={next} />
    </>
  );
}
