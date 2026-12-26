import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { ParsedChapter } from "../types";
import { limitLength } from "./structure";

const TEXT_COL = /^(text|content|contents|body|story|paragraph|passage|script|dialogue|line)$/i;
const TITLE_COL = /^(chapter|chapter ?(title|name|number|no\.?)|section|title|heading|part|scene)$/i;
const ROWS_PER_SECTION = 40;

/**
 * Two shapes of table:
 * - with a text column (text, content, body...): rows are paragraphs, grouped by the chapter column;
 * - anything else: every row is read out as "Header: value" sentences.
 */
export function rowsToChapters(rows: string[][], sheetName: string): ParsedChapter[] {
  const clean = rows.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return [];
  const [header, ...body] = clean;
  const textCol = header.findIndex((h) => TEXT_COL.test(h));

  if (textCol >= 0 && body.length) {
    const titleCol = header.findIndex((h, i) => i !== textCol && TITLE_COL.test(h));
    const chapters: ParsedChapter[] = [];
    let lastKey: string | null = null;
    for (const row of body) {
      const text = row[textCol];
      if (!text) continue;
      const key: string = titleCol >= 0 ? row[titleCol] || lastKey || sheetName : sheetName;
      if (key !== lastKey) {
        chapters.push({ title: /^\d+$/.test(key) ? `Chapter ${key}` : key, text });
        lastKey = key;
      } else chapters.at(-1)!.text += `\n\n${text}`;
    }
    if (chapters.length) return limitLength(chapters);
  }

  const lines = body.length
    ? body.map((row) =>
        row
          .map((cell, i) => (cell ? (header[i] ? `${header[i]}: ${cell}` : cell) : ""))
          .filter(Boolean)
          .join(". ")
          .replace(/([^.!?])$/, "$1."),
      )
    : [header.filter(Boolean).join(". ")];
  const out: ParsedChapter[] = [];
  for (let i = 0; i < lines.length; i += ROWS_PER_SECTION) {
    const end = Math.min(i + ROWS_PER_SECTION, lines.length);
    out.push({
      title: lines.length > ROWS_PER_SECTION ? `${sheetName}, rows ${i + 1} to ${end}` : sheetName,
      text: lines.slice(i, end).join("\n\n"),
    });
  }
  return out;
}

export function parseCsv(buffer: Buffer): ParsedChapter[] {
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  return rowsToChapters(data, "Table");
}

export function parseXlsx(buffer: Buffer): ParsedChapter[] {
  const book = XLSX.read(buffer, { type: "buffer", cellDates: true });
  return book.SheetNames.flatMap((name) =>
    rowsToChapters(XLSX.utils.sheet_to_json<string[]>(book.Sheets[name], { header: 1, raw: false, defval: "" }), name),
  );
}
