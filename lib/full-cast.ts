import "server-only";
import type { Types } from "mongoose";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { findCharacters } from "./analysis/characters";
import { castPeople, fullCast, isVoice, type FullCast, type Person } from "./player/cast";
import { VOICE_TYPES } from "./player/choose";
import type { Choices } from "./player/choices";

interface Stored {
  fullCast?: boolean | null;
  characters?: { name?: string | null; gender?: string | null; lines?: number | null; voice?: string | null }[] | null;
}
export const personList = (book: Stored): Person[] =>
  (book.characters ?? []).flatMap(({ name, gender, lines, voice }) =>
    name && isVoice(voice) ? [{ name, voice, lines: lines ?? 0, gender: gender === "male" || gender === "female" ? gender : null }] : [],
  );
/** The voices of the characters, for a book that has a full cast. */
export const peopleOf = (book: Stored) => (book.fullCast ? Object.fromEntries(personList(book).map((p) => [p.name, p.voice])) : undefined);

/** Everything about the voices of a book, for its owner. */
export const choicesOf = (book: Stored & { cast?: unknown }, voice?: { type?: string | null; man?: string | null } | null): Choices => ({
  type: VOICE_TYPES.find((t) => t === voice?.type) ?? null,
  cast: fullCast(book.cast, voice?.man, peopleOf(book)),
  fixed: Boolean(book.cast),
  characters: personList(book),
});

/** Finds everybody who speaks and gives them a voice. Runs once per book, without AI. */
export async function settleCharacters(bookId: Types.ObjectId, cast: FullCast) {
  const chapters = await Chapter.find({ bookId }, "rawText teller").sort({ chapterNumber: 1 }).lean();
  const { characters, speakers } = findCharacters(chapters.map((c) => c.rawText));
  const firstPerson = chapters.some((c) => c.teller === "male" || c.teller === "female");
  // Voices that were picked before stay, also when a story is edited.
  const before = new Map(personList((await Book.findById(bookId).select("characters").lean()) ?? {}).map((p) => [p.name, p.voice]));
  const people = castPeople(characters, cast, firstPerson).map((p) => ({ ...p, voice: before.get(p.name) ?? p.voice }));
  await Chapter.bulkWrite(chapters.map((c, i) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { speakers: speakers[i] } } } })));
  await Book.updateOne({ _id: bookId }, { $set: { characters: people } });
  return people;
}
