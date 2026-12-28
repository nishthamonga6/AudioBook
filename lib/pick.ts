import type { Mood } from "./types";

export const TIMES = [15, 30, 60] as const;
export type Time = (typeof TIMES)[number];

/** A book that could be suggested, with what is still to be heard of it. */
export interface Candidate {
  key: string;
  title: string;
  author?: string;
  moods: Mood[];
  from: "library" | "discover";
  bookId?: string;
  freeId?: string;
  started: boolean;
  /** Length of the chapters that are left, the next one first. */
  left: { number: number; minutes: number }[];
}
export interface Suggestion {
  book: Candidate;
  /** The chapters that fit in the time: at least one, even when it is longer than that. */
  first: number;
  last: number;
  minutes: number;
  /** The next chapter alone takes longer than there is time. */
  partly: boolean;
}

/** As many whole chapters as fit, give or take a few minutes. */
export function fit(left: Candidate["left"], time: number): Omit<Suggestion, "book"> {
  let count = 1;
  let minutes = left[0].minutes;
  while (left[count] && minutes + left[count].minutes <= time * 1.15) minutes += left[count++].minutes;
  return { first: left[0].number, last: left[count - 1].number, minutes, partly: minutes > time * 1.15 };
}

/** One book for this mood and this much time, or null when nothing is left. The same question gives the same answer. */
export function pickBook(books: Candidate[], mood: Mood, time: number, skip: string[] = []): Suggestion | null {
  const score = ({ book, minutes, partly }: Suggestion) =>
    (book.started ? 3 : 0) + (book.from === "library" ? 2 : 0) + (book.moods[0] === mood ? 1 : 0) + 2 * (partly ? time / minutes : Math.min(1, minutes / time));
  const options = books
    .filter((b) => b.left.length && b.moods.includes(mood) && !skip.includes(b.key))
    .map((book) => ({ book, ...fit(book.left, time) }));
  return options.sort((a, b) => score(b) - score(a) || a.book.title.localeCompare(b.book.title))[0] ?? null;
}
