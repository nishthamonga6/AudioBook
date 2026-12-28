import type { Metadata } from "next";
import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import { Reader } from "@/components/Reader";
import { aiCompanies, mayUseAi } from "@/lib/ai-consent";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { choicesOf } from "@/lib/full-cast";
import { nextPart, seriesOf } from "@/lib/series";
import { mayShare } from "@/lib/together";
import { isSilent } from "@/lib/upload-limit";
import { minutesFor } from "@/lib/timeline";
import { hasElevenLabs } from "@/lib/tts/elevenlabs";
import type { ChapterMeta } from "@/lib/types";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { User } from "@/models/User";

interface Props {
  params: Promise<{ "book-id": string }>;
  searchParams: Promise<{ chapter?: string; line?: string; play?: string }>;
}

async function findBook(props: Props) {
  const { userId } = await requireSession();
  const id = (await props.params)["book-id"];
  await connectDb();
  return isValidObjectId(id) ? Book.findOne({ _id: id, userId }).lean() : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await findBook(props))?.title ?? "Not found" };
}

export default async function ReaderPage(props: Props) {
  const book = await findBook(props);
  if (!book) notFound();
  const rows = await Chapter.find({ bookId: book._id })
    .select("chapterNumber title isCompleted wordCount lastPositionSeconds audio.make audio.made audio.size audio.seconds audioOff speakers")
    .sort({ chapterNumber: 1 })
    .lean();
  if (!rows.length) notFound();
  const user = await User.findById(book.userId).select("email voice aiConsent").lean();

  const series = seriesOf(book);
  const shelf = series ? await Book.find({ userId: book.userId }).select("title series freeId").lean() : [];
  const next = nextPart({ id: book._id.toString(), title: book.title, series }, shelf.map((b) => ({ id: b._id.toString(), title: b.title, freeId: b.freeId, series: seriesOf(b) })));

  const query = await props.searchParams;
  const wanted = Number(query.chapter);
  const line = query.line ? Number(query.line) : NaN;
  const start =
    rows.find((c) => c.chapterNumber === wanted) ??
    rows.find((c) => !c.isCompleted && c.lastPositionSeconds > 0) ??
    rows.find((c) => !c.isCompleted) ??
    rows[0];
  const chapters: ChapterMeta[] = rows.map((c) => ({
    id: c._id.toString(),
    chapterNumber: c.chapterNumber,
    title: c.title,
    isCompleted: c.isCompleted,
    recorded: Boolean(c.audio?.make) && !isSilent(c.audio),
    made: c.audio?.made ?? undefined,
    audioOff: c.audioOff ?? undefined,
    speakers: c.speakers ?? undefined,
    minutes: minutesFor(c.wordCount),
  }));
  return (
    <Reader
      bookId={book._id.toString()}
      userId={book.userId.toString()}
      email={user?.email}
      title={book.title}
      chapters={chapters}
      startId={start._id.toString()}
      startAt={Number.isInteger(line) && line >= 0 && start.chapterNumber === wanted ? { line, play: query.play === "1" } : undefined}
      play={query.play === "1"}
      elevenlabs={hasElevenLabs() && mayUseAi(user)}
      ai={{ companies: aiCompanies(), asked: typeof user?.aiConsent === "boolean" }}
      editHref={book.fileType === "story" ? `/write?book=${book._id}` : undefined}
      canShare={mayShare(book)}
      next={next}
      asleep={book.asleep?.chapterId ? { chapterId: book.asleep.chapterId.toString(), seconds: book.asleep.seconds ?? 0 } : null}
      choices={choicesOf(book, user?.voice)}
    />
  );
}
