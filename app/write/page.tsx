import type { Metadata } from "next";
import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { StoryEditor } from "@/components/StoryEditor";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { storyText } from "@/lib/story";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";

export const metadata: Metadata = { title: "Write a story" };

export default async function WritePage({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  const { userId, name } = await requireSession();
  const { book: id } = await searchParams;
  let story;
  if (id !== undefined) {
    await connectDb();
    const book = isValidObjectId(id) ? await Book.findOne({ _id: id, userId, fileType: "story" }).select("title ownWork").lean() : null;
    if (!book) notFound();
    const chapters = await Chapter.find({ bookId: book._id }).select("title rawText").sort({ chapterNumber: 1 }).lean();
    story = { id, title: book.title, text: storyText(chapters.map((c) => ({ title: c.title, text: c.rawText }))), ownWork: book.ownWork ?? false };
  }
  return (
    <>
      <Header name={name} />
      <StoryEditor key={id ?? "new"} story={story} />
    </>
  );
}
