import { api } from "../api";
import { cleanCast, fullCast, type FullCast, type Person } from "./cast";
import { VOICE_TYPES, type VoiceType } from "./choose";

/** The voices of a book, as the account knows them. */
export interface Choices {
  type: VoiceType | null;
  cast: FullCast;
  /** False until a computer has opened the book: its voices are the usual ones and not fixed yet. */
  fixed: boolean;
  /** Everybody who speaks by name. Their voices count while cast.people is there. */
  characters: Person[];
}

// The account decides. This device only keeps a copy, for when there is no internet.
const TYPE = "voxbook-voice";
const CAST = "voxbook-cast-";
export function keepChoices(bookId: string, { type, cast, characters }: Choices) {
  try {
    if (type) localStorage.setItem(TYPE, type);
    else localStorage.removeItem(TYPE);
    localStorage.setItem(CAST + bookId, JSON.stringify({ ...cast, characters }));
  } catch {} // no room, or storage is switched off
}
export function keptChoices(bookId: string): Choices {
  let cast: (Partial<FullCast> & { characters?: Person[] }) | null = null;
  try {
    cast = JSON.parse(localStorage.getItem(CAST + bookId) ?? "null");
  } catch {}
  return { type: keptType(), cast: fullCast(cast, undefined, cast?.people), fixed: true, characters: cast?.characters ?? [] };
}
export function keptType() {
  const type = localStorage.getItem(TYPE);
  return VOICE_TYPES.find((t) => t === type) ?? null;
}
/** The next person on this device has their own. */
export function forgetChoices() {
  for (const key of Object.keys(localStorage)) if (key === TYPE || key === "voxbook-man" || key.startsWith(CAST)) localStorage.removeItem(key);
}
/** The male voice picked before choices were kept in the account. */
export const oldMan = () => cleanCast({ man: localStorage.getItem("voxbook-man") }).man;

export const loadChoices = (bookId: string) => api<Choices>(`/api/voices?book=${bookId}`, "GET");
/** With `first`, only fills in what the account does not have yet. */
export const saveChoices = (bookId: string, change: { type?: VoiceType; cast?: Partial<FullCast>; first?: boolean; full?: boolean; person?: Pick<Person, "name" | "voice"> }) =>
  api<Choices>("/api/voices", "PATCH", { bookId, ...change });
