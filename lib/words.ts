/** A word list for the reader's own use, and finding words in a sentence. Runs in the browser and on the server. */
export interface Meaning {
  part: string;
  text: string;
  example?: string;
}
export interface Definition {
  /** The word that was found: "run" for "running". */
  word: string;
  meanings: Meaning[];
}
export interface SavedWord {
  id: string;
  word: string;
  meanings: Meaning[];
  /** The sentence it was found in, while that book is still there. */
  from?: { bookId: string; title: string; chapterNumber: number; line: number; quote: string };
}

const WORD = /\p{L}+(?:[’'-]\p{L}+)*/gu;
export const MAX_WORD = 40;
/** The words of a sentence, and the pieces between them. */
export function splitWords(text: string): { text: string; word: boolean }[] {
  const out: { text: string; word: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), word: false });
    out.push({ text: m[0], word: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), word: false });
  return out;
}
/** The word at this place in the text, or null between words. */
export function wordAt(text: string, offset: number): string | null {
  for (const m of text.matchAll(WORD)) if (m.index <= offset && offset <= m.index + m[0].length) return m[0];
  return null;
}
/** As the dictionary writes it: "Mother’s" is looked up as "mother". Null when it is no single word. */
export function lookupForm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const word = raw.trim().toLowerCase().replace(/’/g, "'").replace(/'s$/, "");
  return word.length <= MAX_WORD && /^\p{L}+(?:['-]\p{L}+)*$/u.test(word) ? word : null;
}
/** Simpler forms to try when a word is not in the dictionary, the likeliest first. */
export function roots(word: string): string[] {
  const out: string[] = [];
  const add = (stem: string) => {
    if (stem.length > 1) out.push(stem);
  };
  const undouble = (stem: string) => /([b-df-hj-np-tv-z])\1$/.test(stem) && add(stem.slice(0, -1));
  if (/ies$|ied$/.test(word)) add(`${word.slice(0, -3)}y`);
  if (/(?:s|x|z|ch|sh)es$/.test(word)) add(word.slice(0, -2));
  if (/[^s]s$/.test(word)) add(word.slice(0, -1));
  for (const end of ["ing", "ed"]) {
    if (!word.endsWith(end)) continue;
    const stem = word.slice(0, -end.length);
    undouble(stem);
    add(stem);
    add(`${stem}e`);
  }
  if (/ily$/.test(word)) add(`${word.slice(0, -3)}y`);
  if (/ly$/.test(word)) add(word.slice(0, -2));
  return [...new Set(out)];
}
