import sizes from "../data/discover/index.json";
import type { FileType, Mood } from "./types";
import { minutesFor } from "./timeline";

export interface FreeBook {
  id: string;
  /** Number of the ebook at Project Gutenberg, where the text comes from. */
  gutenberg: number;
  title: string;
  author: string;
  year: number;
  mood: Mood;
  about: string;
  series?: { name: string; number: number };
}
/** All were published before 1930 by authors who died before 1950, so nobody holds a copyright in them any more. */
export const FREE_BOOKS: FreeBook[] = [
  { id: "alice", gutenberg: 11, title: "Alice’s Adventures in Wonderland", author: "Lewis Carroll", year: 1865, mood: "neutral", about: "A girl follows a white rabbit down a hole, and nothing is sensible again.", series: { name: "Alice", number: 1 } },
  { id: "looking-glass", gutenberg: 12, title: "Through the Looking-Glass", author: "Lewis Carroll", year: 1871, mood: "neutral", about: "Alice steps through a mirror into a country laid out like a chessboard.", series: { name: "Alice", number: 2 } },
  { id: "anne", gutenberg: 45, title: "Anne of Green Gables", author: "L. M. Montgomery", year: 1908, mood: "neutral", about: "They asked for a boy to help on the farm. They got Anne, who never stops talking." },
  { id: "pride", gutenberg: 1342, title: "Pride and Prejudice", author: "Jane Austen", year: 1813, mood: "romantic", about: "Elizabeth Bennet dislikes Mr. Darcy at first sight. He has the same trouble." },
  { id: "persuasion", gutenberg: 105, title: "Persuasion", author: "Jane Austen", year: 1817, mood: "romantic", about: "Eight years after she turned him down, he comes back." },
  { id: "jane-eyre", gutenberg: 1260, title: "Jane Eyre", author: "Charlotte Brontë", year: 1847, mood: "romantic", about: "A governess, a brooding house and a laugh from behind a locked door." },
  { id: "frankenstein", gutenberg: 84, title: "Frankenstein", author: "Mary Shelley", year: 1818, mood: "dramatic", about: "A young scientist gives life to a creature, then runs from it." },
  { id: "wild", gutenberg: 215, title: "The Call of the Wild", author: "Jack London", year: 1903, mood: "dramatic", about: "Buck is stolen from his garden and has to become a sled dog in the frozen north." },
  { id: "worlds", gutenberg: 36, title: "The War of the Worlds", author: "H. G. Wells", year: 1898, mood: "dramatic", about: "Something lands on a quiet English common, and it opens from the inside." },
  { id: "hound", gutenberg: 2852, title: "The Hound of the Baskervilles", author: "Arthur Conan Doyle", year: 1902, mood: "suspense", about: "Sherlock Holmes, a family curse and enormous footprints on the moor." },
  { id: "dracula", gutenberg: 345, title: "Dracula", author: "Bram Stoker", year: 1897, mood: "suspense", about: "A lawyer visits a client in a castle and slowly understands that he is a prisoner." },
  { id: "screw", gutenberg: 209, title: "The Turn of the Screw", author: "Henry James", year: 1898, mood: "suspense", about: "A new governess sees people at the windows whom nobody else will talk about." },
];
export const freeBook = (id: unknown) => FREE_BOOKS.find((b) => b.id === id);
export const sizeOf = (id: string) => (sizes as Record<string, { chapters: number; words: number }>)[id];
export const minutesOf = (id: string) => minutesFor(sizeOf(id).words);
export const sourceOf = (b: FreeBook) => `https://www.gutenberg.org/ebooks/${b.gutenberg}`;
export const LICENCE = "Public domain";
/** What the library shows instead of PDF or DOCX. */
export const KIND: Record<FileType, string> = { pdf: "PDF", docx: "DOCX", csv: "CSV", xlsx: "XLSX", discover: "Free", story: "Story" };
