import { NextResponse } from "next/server";
import { createBook } from "@/lib/new-book";
import { handleUser, HttpError } from "@/lib/http";
import { detectType, parseFile, UnreadableFile } from "@/lib/parsers";
import { allow } from "@/lib/rate-limit";
import { MAX_UPLOAD_MB as maxMb } from "@/lib/upload-limit";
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
    const id = await createBook(userId, { title, fileType: type }, chapters);
    return NextResponse.json({ id, chapters: chapters.length }, { status: 201 });
  });
}
