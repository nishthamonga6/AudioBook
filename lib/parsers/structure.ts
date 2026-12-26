import type { ParsedChapter } from "../types";

const NUM = "(?:\\d{1,3}|[ivxlc]{1,7}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty)";
const HEADING = new RegExp(
  `^(?:(?:chapter|part|section|act|scene|book|episode)\\s+(?:the\\s+)?${NUM}(?:-\\w+)?\\b.{0,80}` +
    `|(?:prologue|epilogue|introduction|foreword|preface|afterword|interlude|conclusion)\\b.{0,50}` +
    `|अध्याय\\s*.{1,60})$`,
  "i",
);

export function isHeading(line: string) {
  const s = line.trim();
  if (!s || s.length > 100) return false;
  if (/(?:\.{3,}|…|\s{3,})\s*\d+$/.test(s)) return false; // table-of-contents row
  if (!HEADING.test(s)) return false;
  // "Part one of the plan was simple." is a sentence, "Chapter 1. The Door" is not.
  return !/[.,;]$/.test(s) || s.split(/\s+/).length <= 3;
}

export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

const PART_WORDS = 2200;
const MAX_WORDS = 5000;

/** Cuts long text into even parts, always between paragraphs. */
function intoParts(text: string, target: number): string[] {
  const parts = Math.max(1, Math.round(countWords(text) / target));
  const goal = countWords(text) / parts;
  const out: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const p of text.split(/\n{2,}/)) {
    current.push(p);
    words += countWords(p);
    if (words >= goal && out.length < parts - 1) {
      out.push(current.join("\n\n"));
      current = [];
      words = 0;
    }
  }
  if (current.length) out.push(current.join("\n\n"));
  return out;
}

/** Splits over-long chapters so each can be analysed and narrated in one go. */
export function limitLength(chapters: ParsedChapter[]): ParsedChapter[] {
  return chapters.flatMap((c) => {
    if (countWords(c.text) <= MAX_WORDS) return [c];
    const parts = intoParts(c.text, PART_WORDS);
    return parts.map((text, i) => ({ title: `${c.title} (${i + 1}/${parts.length})`, text }));
  });
}

/** Paragraphs separated by blank lines in, chapters out. */
export function toChapters(text: string): ParsedChapter[] {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chapters: { title: string; body: string[] }[] = [];
  let front: string[] = [];
  for (const p of paragraphs) {
    const [first, ...rest] = p.split("\n");
    if (isHeading(first)) {
      chapters.push({ title: first.trim(), body: rest.length ? [rest.join("\n")] : [] });
    } else if (chapters.length) {
      chapters.at(-1)!.body.push(p);
    } else front.push(p);
  }

  // A heading with nothing under it is a contents-page entry.
  const real = chapters.filter((c) => c.body.length);
  if (!real.length) {
    const all = paragraphs.join("\n\n");
    if (!all) return [];
    const parts = intoParts(all, PART_WORDS);
    return parts.map((t, i) => ({ title: parts.length > 1 ? `Part ${i + 1}` : "Full text", text: t }));
  }
  const out = real.map((c) => ({ title: c.title, text: c.body.join("\n\n") }));
  if (countWords(front.join(" ")) >= 40) out.unshift({ title: "Opening", text: front.join("\n\n") });
  return limitLength(out);
}
