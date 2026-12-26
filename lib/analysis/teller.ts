import type { Teller } from "../types";

/** Raise this when the rules below change, so books are looked at again. */
export const TELLER_VERSION = 1;

export interface TellerResult {
  /** Null when the words alone do not settle it. */
  teller: Teller | null;
  /** Chapters with the same key are told by the same person. */
  group: string;
}

// What only a woman, or only a man, normally says about themselves.
const SHE_SELF =
  /\bmy (?:own |bare |heavy |swollen |sensitive |black |red |little )?(?:dress|bra|panties|breasts?|boobs|tits|nipples?|clit|pussy|lipstick|mascara|heels|purse|skirt|leggings|blouse|womb)\b|\bI['’]m (?:a|the|an? \w+) (?:woman|girl)\b/gi;
const HE_SELF =
  /\bmy (?:own |hard |aching |throbbing |thick |rough |little )?(?:cock|dick|balls|erection|beard|stubble)\b|\bI['’]m (?:a|the|an? \w+) man\b/gi;
const HE = /\b(?:he|him|his|himself)\b/gi;
const SHE = /\b(?:she|her|hers|herself)\b/gi;
const SPEECH = /“[^”]*(?:”|(?=\n\n)|$)|"[^"\n]*"/g;

const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;

export function evidence(text: string) {
  const told = text.replace(SPEECH, " ");
  const words = told.split(/\s+/).length;
  return { words, i: count(told, /\bI\b/g), sheSelf: count(told, SHE_SELF), heSelf: count(told, HE_SELF), he: count(told, HE), she: count(told, SHE) };
}
type Evidence = ReturnType<typeof evidence>;
const add = (a: Evidence, b: Evidence): Evidence => ({
  words: a.words + b.words,
  i: a.i + b.i,
  sheSelf: a.sheSelf + b.sheSelf,
  heSelf: a.heSelf + b.heSelf,
  he: a.he + b.he,
  she: a.she + b.she,
});

/** `sure` asks for clear words about the storyteller; without it the people they write about also count. */
export function weigh(e: Evidence, sure: boolean): Teller | null {
  if (e.words < 150) return null;
  if (e.i / e.words < 0.004) return "none";
  if (e.i / e.words < 0.015) return null;
  const self = e.sheSelf - e.heSelf;
  const clear = Math.max(e.sheSelf, e.heSelf) >= 3 && Math.max(e.sheSelf, e.heSelf) >= 3 * Math.min(e.sheSelf, e.heSelf);
  if (clear) return self > 0 ? "female" : "male";
  if (sure) return null;
  // A storyteller is "I", so in most love stories the other person is the pronoun seen most.
  const lean = Math.log2((e.he + 5) / (e.she + 5)) + self;
  return Math.abs(lean) < 2 ? null : lean > 0 ? "female" : "male";
}

/** A quick guess for one chapter, used only until something better is known. */
export const guessTeller = (text: string) => weigh(evidence(text), false);

const part = (title: string) => title.match(/^(.*?)\s*\((\d+)\/\d+\)$/);
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim();

/** Finds the name at the top of each chapter ("Zade", "The Shadow"): in the title, or as the first words. */
function labels(chapters: { title: string; rawText: string }[]) {
  const all = chapters.map((c) => c.rawText).join("\n");
  const starts = chapters.map((c) => {
    const out: string[] = [];
    const words = c.rawText.trimStart().slice(0, 120).split(/\s+/);
    for (let n = 1; n <= 4 && /^\p{Lu}[\p{L}’'.-]*$/u.test(words[n - 1] ?? ""); n++) out.push(words.slice(0, n).join(" "));
    return out;
  });
  const seen = new Map<string, number>();
  for (const s of starts) for (const p of s) seen.set(p, (seen.get(p) ?? 0) + 1);
  // One word can be the start of any sentence, unless the book never writes it small.
  const isName = (p: string) => p.includes(" ") || (p.length > 2 && !new RegExp(`(?<!\\p{L})${p.toLowerCase().replace(/[.]/g, "\\.")}(?!\\p{L})`, "u").test(all));
  return chapters.map((c, i) => {
    const title = plain((part(c.title)?.[1] ?? c.title).replace(/\b(?:chapter|part|prologue|epilogue|opening|section)\b/gi, " ").replace(/\b(?:\d+|[ivxlc]+)\b/gi, " "));
    if (title && chapters.filter((o) => plain(o.title).includes(title)).length > 1) return title;
    // The most shared start wins; the longer one when equal ("The Shadow" over "The").
    const best = starts[i].filter((p) => seen.get(p)! > 1 && isName(p)).sort((a, b) => seen.get(b)! - seen.get(a)! || b.length - a.length)[0];
    return best ? plain(best) : null;
  });
}

/** Works out who tells every chapter of a book, using the whole book. Chapters must be in order. */
export function findTellers(chapters: { title: string; rawText: string }[]): TellerResult[] {
  const names = labels(chapters);
  const groups: string[] = [];
  chapters.forEach((c, i) => {
    const p = part(c.title);
    const continued = p && Number(p[2]) > 1 && part(chapters[i - 1]?.title ?? "")?.[1] === p[1];
    groups.push(continued ? groups[i - 1] : names[i] ? `name:${names[i]}` : `chapter:${i}`);
  });
  const sums = new Map<string, Evidence>();
  chapters.forEach((c, i) => {
    const e = evidence(c.rawText);
    const old = sums.get(groups[i]);
    sums.set(groups[i], old ? add(old, e) : e);
  });
  return groups.map((group) => ({ group, teller: weigh(sums.get(group)!, true) }));
}
