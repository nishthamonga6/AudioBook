import { NextResponse } from "next/server";
import { analyzeWithRules } from "@/lib/analysis/rules";
import { topMoods } from "@/lib/analysis";
import { toUnits } from "@/lib/analysis/units";
import { handleUser, HttpError } from "@/lib/http";
import { detectType, parseFile, UnreadableFile } from "@/lib/parsers";
import { countWords } from "@/lib/parsers/structure";
import { allow } from "@/lib/rate-limit";
import { maxUploadMb } from "@/lib/upload-limit";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";

export const maxDuration = 60;
const MAX_CHAPTERS = 600;

export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const maxMb = maxUploadMb();
    const tooBig = new HttpError(413, `That file is over ${maxMb} MB.`);
    if (Number(req.headers.get("content-length") ?? 0) > (maxMb + 0.4) * 1024 * 1024) throw tooBig;
    if (!(await allow(`upload:${userId}`, 60, 3600))) throw new HttpError(429, "That is a lot of books. Try again in an hour.");

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, "Pick a file first.");
    if (file.size > maxMb * 1024 * 1024) throw tooBig;

    const buffer = Buffer.from(await file.arrayBuffer());
    let type, chapters;
    try {
      type = detectType(file.name, buffer);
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
      file.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 140) ||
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
    } catch (err) {
      await Chapter.deleteMany({ bookId: book._id });
      await Book.deleteOne({ _id: book._id });
      throw err;
    }
    return NextResponse.json({ id: book._id.toString(), chapters: chapters.length }, { status: 201 });
  });
}
