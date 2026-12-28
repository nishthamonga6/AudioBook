import { countWords, isHeading, limitLength, toChapters } from "./parsers/structure";
import type { ParsedChapter } from "./types";

export const MAX_STORY_CHARS = 500_000;
export const MAX_STORY_TITLE = 140;
/** Titles given by VoxBook, not by the writer. */
const AUTO = /^(?:Full text|Part \d+)$/;
const PIECE = / \((\d+)\/\d+\)$/; // from limitLength

/** Text as somebody types or pastes it, cut into chapters. "# Name" or "Chapter 2" on a line of its own starts one. */
export function parseStory(raw: string): ParsedChapter[] {
  const text = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
  // Without empty lines every line is a paragraph. With them, a single line break stays inside its paragraph.
  const spaced = /\n{2,}/.test(text) ? text : text.replace(/\n/g, "\n\n");
  const chapters: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }];
  for (const line of spaced.split("\n")) {
    const hash = line.match(/^#{1,3}\s+(\S.*)$/)?.[1];
    if (hash || isHeading(line)) chapters.push({ title: (hash ?? line).trim().slice(0, 200), lines: [] });
    else chapters.at(-1)!.lines.push(line);
  }
  const full = chapters.map(({ title, lines }) => ({ title, text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() })).filter((c) => c.text);
  if (full.length && full.every((c) => c.title === null)) return toChapters(full[0].text);
  return limitLength(full.map((c) => ({ title: c.title ?? "Opening", text: c.text })));
}

/** The other way round, for editing. */
export function storyText(chapters: ParsedChapter[]): string {
  if (chapters.every((c) => AUTO.test(c.title))) return chapters.map((c) => c.text).join("\n\n");
  return chapters.map(({ title, text }) => (Number(title.match(PIECE)?.[1] ?? 1) > 1 ? text : `# ${title.replace(PIECE, "")}\n\n${text}`)).join("\n\n");
}

/**
 * Which old chapter becomes which new one: the same text first, then the same title, then the same place. A number is
 * the index of the old chapter; `same` means that nothing about its text changed.
 */
export function matchChapters(before: ParsedChapter[], after: ParsedChapter[]): { from: number | null; same: boolean }[] {
  const free = new Set(before.keys());
  const out = after.map((): { from: number | null; same: boolean } => ({ from: null, same: false }));
  const take = (i: number, from: number | undefined, same: boolean) => {
    if (from === undefined || out[i].from !== null) return;
    free.delete(from);
    out[i] = { from, same };
  };
  after.forEach((c, i) => take(i, [...free].find((k) => before[k].text === c.text), true));
  after.forEach((c, i) => out[i].from === null && take(i, [...free].find((k) => before[k].title === c.title), false));
  after.forEach((_, i) => out[i].from === null && take(i, free.has(i) ? i : undefined, false));
  return out;
}

/** New line numbers for notes after an edit: the same sentence when it is still there, otherwise about the same place. */
export function moveLines(marks: { line: number; quote: string }[], lines: string[]): number[] {
  const used = new Set<number>();
  const taken = marks.map(({ line, quote }) => {
    const all = lines.flatMap((text, i) => (text === quote && !used.has(i) ? [i] : []));
    const best = all.sort((a, b) => Math.abs(a - line) - Math.abs(b - line))[0];
    if (best !== undefined) used.add(best);
    return best;
  });
  return taken.map((best, i) => {
    if (best !== undefined) return best;
    let at = Math.min(marks[i].line, Math.max(0, lines.length - 1));
    while (used.has(at)) at++;
    used.add(at);
    return at;
  });
}

export const storySize = (chapters: ParsedChapter[]) => chapters.reduce((n, c) => n + countWords(c.text), 0);
