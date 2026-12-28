import { FREE_BOOKS, freeBook } from "./discover";

/** Which series a book belongs to, and where in it. */
export interface Series {
  name: string;
  number: number;
}
export const MAX_SERIES_NAME = 100;
interface Shelved {
  id: string;
  title: string;
  series: Series | null;
}
interface Stored {
  title: string;
  freeId?: string | null;
  /** An empty name means: the reader said it is not in a series. */
  series?: { name?: string | null; number?: number | null } | null;
}

const same = (a: string, b: string) => fold(a) === fold(b);
const fold = (s: string) => s.toLowerCase().replace(/^the /, "").replace(/ (?:series|saga|trilogy)$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const NUMBER = `(\\d{1,2}(?:\\.5)?|${WORDS.join("|")})`;
const PART = `(?:book|part|volume|vol\\.?|no\\.?|#)\\s*#?${NUMBER}`;
const toNumber = (raw: string) => WORDS.indexOf(raw.toLowerCase()) + 1 || Number(raw);
const PATTERNS: [RegExp, name: number, number: number][] = [
  [new RegExp(`\\(([^()]{2,}?)[,:]?\\s+${PART}\\)`, "i"), 1, 2], // Title (Series, Book 2)
  [new RegExp(`\\b${PART}\\s+(?:of|in)\\s+(.{2,}?)(?:\\s+series)?\\)?$`, "i"), 2, 1], // Title: Book 2 of the Series
  [new RegExp(`^(.{2,}?)[\\s,:_–—-]+${PART}(?=$|[\\s:,.)_–—-])`, "i"), 1, 2], // Series Book 2: Title
];
/** Reads "Book 2 of …" out of a title. Never guesses from a bare number, or Catch-22 would become a series. */
export function guessSeries(title: string): Series | null {
  for (const [re, name, number] of PATTERNS) {
    const m = title.replace(/_/g, " ").match(re);
    const found = m?.[name].replace(/[\s,:–—-]+$/, "").trim();
    if (m && found) return { name: found.slice(0, MAX_SERIES_NAME), number: toNumber(m[number]) };
  }
  return null;
}
/** What the reader chose, or else what the book itself tells. */
export function seriesOf({ series, freeId, title }: Stored): Series | null {
  if (series) return series.name ? { name: series.name, number: series.number ?? 1 } : null;
  return freeBook(freeId)?.series ?? guessSeries(title);
}
/** Null when the input is not a series. */
export function cleanSeries(raw: unknown): Series | null {
  const { name, number } = (raw && typeof raw === "object" ? raw : {}) as { name?: unknown; number?: unknown };
  const text = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  return text && text.length <= MAX_SERIES_NAME && typeof number === "number" && number >= 0 && number <= 999 ? { name: text, number: Math.round(number * 10) / 10 } : null;
}

/** Books of a series together and in order; a book on its own stays loose. */
export function groupSeries<B extends Shelved>(books: B[]): { groups: { name: string; books: B[] }[]; loose: B[] } {
  const by = new Map<string, B[]>();
  for (const b of books) if (b.series) by.set(fold(b.series.name), [...(by.get(fold(b.series.name)) ?? []), b]);
  const groups = [...by.values()].filter((list) => list.length > 1).map((list) => ({ name: list[0].series!.name, books: list.sort((a, b) => a.series!.number - b.series!.number || a.title.localeCompare(b.title)) }));
  const grouped = new Set(groups.flatMap((g) => g.books.map((b) => b.id)));
  return { groups, loose: books.filter((b) => !grouped.has(b.id)) };
}

/** The next part: from the library, or else from Discover. */
export type NextPart = { title: string; series: Series } & ({ bookId: string } | { freeId: string });
export function nextPart(book: Shelved, library: (Shelved & { freeId?: string | null })[]): NextPart | null {
  if (!book.series) return null;
  const { name, number } = book.series;
  const after = <T extends { series?: Series | null }>(list: T[]) => list.filter((b) => b.series && same(b.series.name, name) && b.series.number > number).sort((a, b) => a.series!.number - b.series!.number)[0];
  const mine = after(library);
  const free = after(FREE_BOOKS.filter((f) => !library.some((b) => b.freeId === f.id)));
  if (free && (!mine || free.series!.number < mine.series!.number)) return { title: free.title, series: free.series!, freeId: free.id };
  return mine ? { title: mine.title, series: mine.series!, bookId: mine.id } : null;
}
