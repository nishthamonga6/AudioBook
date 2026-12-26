import { NextResponse } from "next/server";
import { analyzeWithRules } from "@/lib/analysis/rules";
import { topMoods } from "@/lib/analysis";
import { toUnits } from "@/lib/analysis/units";
import { handleUser, HttpError } from "@/lib/http";
import { detectType, parseFile, UnreadableFile } from "@/lib/parsers";
import { countWords } from "@/lib/parsers/structure";
import { allow } from "@/lib/rate-limit";
import { settleTellers } from "@/lib/tellers";
import { MAX_UPLOAD_MB as maxMb } from "@/lib/upload-limit";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { UploadPiece } from "@/models/UploadPiece";

export const maxDuration = 60;
const MAX_CHAPTERS = 600;

/** Puts a file back together that was sent in pieces, and clears the pieces away. */
async function joinPieces(userId: string, uploadId: string, size: number) {
  const pieces = await UploadPiece.find({ userId, uploadId }).sort({ index: 1 });
  const buffer = Buffer.concat(pieces.map((p) => p.data));
  if (!size || buffer.length !== size || pieces.some((p, i) => p.index !== i)) {
    throw new HttpError(409, "Part of the file did not arrive. Please upload it again.");
  }
  await UploadPiece.deleteMany({ userId, uploadId });
  return buffer;
}

export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const tooBig = new HttpError(413, `That file is over ${maxMb} MB.`);
    if (Number(req.headers.get("content-length") ?? 0) > (maxMb + 0.4) * 1024 * 1024) throw tooBig;
    if (!(await allow(`upload:${userId}`, 60, 3600))) throw new HttpError(429, "That is a lot of books. Try again in an hour.");

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    const uploadId = String(form?.get("uploadId") ?? "");
    let name: string;
    let buffer: Buffer;
    if (uploadId) {
      name = String(form?.get("name") ?? "");
      buffer = await joinPieces(userId, uploadId, Number(form?.get("size")));
    } else {
      if (!(file instanceof File) || !file.size) throw new HttpError(400, "Pick a file first.");
      if (file.size > maxMb * 1024 * 1024) throw tooBig;
      name = file.name;
      buffer = Buffer.from(await file.arrayBuffer());
    }
    if (buffer.length > maxMb * 1024 * 1024) throw tooBig;

    let type, chapters;
    try {
      type = detectType(name, buffer);
      chapters = await parseFile(type, buffer);
    } catch (err) {
      if (err instanceof UnreadableFile) throw new HttpError(422, err.message);
      throw err;
    }
    if (chapters.length > MAX_CHAPTERS) {
      throw new HttpError(422, `This file has ${chapters.length} sections. The limit is ${MAX_CHAPTERS}, so split it first.`);
    }

    const title =
      String(form?.get("title") ?? "").trim().slice(0, 140) ||
      name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 140) ||
      "Untitled";
    // First guess at the mood from the opening; the AI pass refines it chapter by chapter.
    const sample = chapters.slice(0, 5).map((c) => c.text).join("\n\n").slice(0, 60_000);

    await Chapter.init();
    const book = await Book.create({
      userId,
      title,
      fileType: type,
      moodTags: topMoods(analyzeWithRules(toUnits(sample))),
      totalChapters: chapters.length,
    });
    try {
      await Chapter.insertMany(
        chapters.map((c, i) => ({
          bookId: book._id,
          chapterNumber: i + 1,
          title: c.title.slice(0, 200),
          rawText: c.text,
          wordCount: countWords(c.text),
        })),
      );
      await settleTellers(book._id);
    } catch (err) {
      await Chapter.deleteMany({ bookId: book._id });
      await Book.deleteOne({ _id: book._id });
      throw err;
    }
    return NextResponse.json({ id: book._id.toString(), chapters: chapters.length }, { status: 201 });
  });
}
