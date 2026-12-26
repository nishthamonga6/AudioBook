import type { FileType, ParsedChapter } from "../types";
import { parseDocx } from "./docx";
import { toChapters } from "./structure";
import { parseCsv, parseXlsx } from "./table";

export class UnreadableFile extends Error {}

/** Checks the name and the first bytes, so a renamed file is caught early. */
export function detectType(name: string, bytes: Uint8Array): FileType {
  const ext = name.toLowerCase().split(".").pop();
  const startsWith = (s: string) => Buffer.from(bytes.subarray(0, 1024)).toString("latin1").includes(s);
  if (ext === "pdf" && startsWith("%PDF-")) return "pdf";
  if ((ext === "docx" || ext === "xlsx") && bytes[0] === 0x50 && bytes[1] === 0x4b) return ext;
  if (ext === "csv" && !bytes.subarray(0, 4096).includes(0)) return "csv";
  if (ext && ["pdf", "docx", "csv", "xlsx"].includes(ext)) {
    throw new UnreadableFile(`This is not a real .${ext} file. Try exporting it again.`);
  }
  throw new UnreadableFile("Only .pdf, .docx, .csv and .xlsx files work here.");
}

export async function parseFile(type: FileType, buffer: Buffer): Promise<ParsedChapter[]> {
  let chapters: ParsedChapter[];
  try {
    if (type === "pdf") {
      const { parsePdf } = await import("./pdf");
      chapters = toChapters(await parsePdf(new Uint8Array(buffer)));
    } else if (type === "docx") chapters = await parseDocx(buffer);
    else chapters = type === "csv" ? parseCsv(buffer) : parseXlsx(buffer);
  } catch (err) {
    console.error("parse failed", err);
    const locked = err instanceof Error && /password|encrypt/i.test(`${err.name} ${err.message}`);
    throw new UnreadableFile(
      locked ? "This file is password protected. Remove the password first." : "We could not read this file. It may be damaged.",
    );
  }
  if (!chapters.some((c) => /[\p{L}\p{N}]/u.test(c.text))) {
    throw new UnreadableFile(
      type === "pdf" ? "No text found. Scanned pages are pictures, so they cannot be read aloud." : "This file has no text in it.",
    );
  }
  return chapters;
}
