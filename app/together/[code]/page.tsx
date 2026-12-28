import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Together } from "@/components/Together";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { choicesOf } from "@/lib/full-cast";
import { HttpError } from "@/lib/http";
import { openRoom } from "@/lib/rooms";
import { Chapter } from "@/models/Chapter";
import { User } from "@/models/User";

export const metadata: Metadata = { title: "Listen together", referrer: "no-referrer", robots: { index: false } };

export default async function TogetherPage({ params }: { params: Promise<{ code: string }> }) {
  const { userId, name } = await requireSession();
  const { code } = await params;
  await connectDb();
  const open = await openRoom(userId, code).catch((e) => (e instanceof HttpError ? null : Promise.reject(e)));
  if (!open) {
    return (
      <>
        <Header name={name} />
        <main className="mx-auto max-w-3xl px-5 pt-10 sm:px-8">
          <h1 className="font-display text-2xl font-semibold tracking-tight">This room is closed</h1>
          <p className="mt-2 text-sm leading-relaxed text-soft">Rooms end when the host closes them, or some hours after the host has left. Ask your friend for a new link.</p>
          <Link href="/library" className="cta mt-6">To your library</Link>
        </main>
      </>
    );
  }
  const { room, book, host } = open;
  const [owner, chapters] = await Promise.all([
    User.findById(room.hostId).select("name voice").lean(),
    Chapter.find({ bookId: book._id }).select("chapterNumber title speakers audio.made").sort({ chapterNumber: 1 }).lean(),
  ]);
  const { cast, characters } = choicesOf(book, owner?.voice);
  return (
    <>
      <Header name={name} />
      <Together
        code={code}
        host={host}
        hostName={owner?.name ?? "Your friend"}
        bookId={host ? book._id.toString() : undefined}
        title={book.title}
        author={book.author ?? undefined}
        chapters={chapters.map((c) => ({ id: c._id.toString(), title: c.title }))}
        startId={room.position.chapterId!.toString()}
        cast={cast}
        characters={characters.map((c) => c.name)}
      />
    </>
  );
}
