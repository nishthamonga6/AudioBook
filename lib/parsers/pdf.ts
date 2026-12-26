import { getData } from "pdf-parse/worker"; // must load before pdf-parse on serverless
import { PDFParse } from "pdf-parse";
import { isHeading } from "./structure";

PDFParse.setWorker(getData());

/** Text that repeats at the top or bottom of many pages (running titles, page numbers). */
export function stripFurniture(pages: string[][]) {
  const key = (s: string) => s.toLowerCase().replace(/\d+/g, "#").trim();
  const counts = new Map<string, number>();
  for (const lines of pages) {
    // Two lines deep, because a title and a page number often sit together.
    const edges = new Set([...lines.slice(0, 2), ...lines.slice(-2)].filter(Boolean).map(key));
    for (const k of edges) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const min = Math.max(3, pages.length * 0.3);
  const junk = (line: string | undefined) =>
    line !== undefined && !isHeading(line) && (/^[-–\s]*(page\s*)?\d{1,4}[-–\s]*$/i.test(line) || (counts.get(key(line)) ?? 0) >= min);
  return pages.map((lines) => {
    let from = 0;
    let to = lines.length;
    while (from < to && junk(lines[from])) from++;
    while (to > from && junk(lines[to - 1])) to--;
    return lines.slice(from, to);
  });
}

/** PDFs store lines, not paragraphs. Joins them back: a short line that ends a sentence ends a paragraph. */
export function linesToText(pages: string[][]) {
  const lines = pages.flat();
  const lengths = lines.map((l) => l.length).filter((n) => n > 20).sort((a, b) => a - b);
  const full = lengths[Math.floor(lengths.length * 0.8)] ?? 80;
  const paragraphs: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) paragraphs.push(current.trim());
    current = "";
  };
  for (const line of lines) {
    if (!line) {
      flush();
      continue;
    }
    if (isHeading(line)) {
      flush();
      paragraphs.push(line);
      continue;
    }
    if (/\p{L}-$/u.test(current) && /^\p{Ll}/u.test(line)) current = current.slice(0, -1) + line;
    else current += (current ? " " : "") + line;
    if (line.length < full * 0.85 && /[.!?…।]["”’')]*$/.test(line)) flush();
  }
  flush();
  return paragraphs.join("\n\n");
}

export async function parsePdf(data: Uint8Array) {
  const parser = new PDFParse({ data });
  try {
    const { pages } = await parser.getText({ pageJoiner: "" });
    return linesToText(
      stripFurniture(pages.map((p) => p.text.trim().split("\n").map((l) => l.replace(/\s+/g, " ").trim()))),
    );
  } finally {
    await parser.destroy();
  }
}
