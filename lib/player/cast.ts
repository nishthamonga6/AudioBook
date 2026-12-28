/** Who reads a book. Every voice has a fixed ID, so the same character sounds the same on every device. */

/** "auto" follows whoever tells the chapter. */
export type NarratorVoice = "auto" | "female" | "male";

export interface Sound {
  /** Below 1 is deeper, and the speaker sounds bigger. */
  pitch: number;
  /** Extra chest tone, in dB. */
  bass: number;
}

export type ManVoice = "manly" | "husky" | "smooth" | "deep";
/** The choices under "His voice". */
export const MEN: Record<ManVoice, { name: string; voice: string; sound?: Sound }> = {
  // Naturally low, so it hardly needs shaping. Too much of the lively melody made him sound girlish.
  manly: { name: "Deep and manly", voice: "am_onyx", sound: { pitch: 0.97, bass: 1.5 } },
  husky: { name: "Husky", voice: "am_liam", sound: { pitch: 0.97, bass: 1 } },
  smooth: { name: "Smooth", voice: "am_fenrir" },
  deep: { name: "Extra deep", voice: "am_michael", sound: { pitch: 0.86, bass: 3 } },
};
/** The files are in public/vendor/voices. All American. */
export const WOMEN: Record<string, string> = { af_heart: "Heart", af_bella: "Bella", af_nicole: "Nicole, always hushed" };
export const OTHER_MEN: Record<string, string> = { am_michael: "Michael", am_fenrir: "Fenrir", am_liam: "Liam", am_onyx: "Onyx", am_puck: "Puck" };

/** The voices of one book. */
export interface FullCast {
  narrator: NarratorVoice;
  man: ManVoice;
  woman: string;
  /** Another man, in a chapter told by him, and another woman in a chapter told by her. */
  otherMan: string;
  otherWoman: string;
}
export type Cast = Pick<FullCast, "narrator" | "man"> & Partial<FullCast>;

/** Two people in one conversation must never share a voice. */
export const usualOtherMan = (man: ManVoice) => (MEN[man].voice === "am_michael" ? "am_fenrir" : "am_michael");
export const usualOtherWoman = (woman: string) => (woman === "af_bella" ? "af_heart" : "af_bella");

const has = (table: object, key: unknown): key is string => typeof key === "string" && Object.hasOwn(table, key);
const VALID: { [K in keyof FullCast]: (v: unknown) => boolean } = {
  narrator: (v) => v === "auto" || v === "female" || v === "male",
  man: (v) => has(MEN, v),
  woman: (v) => has(WOMEN, v),
  otherMan: (v) => has(OTHER_MEN, v),
  otherWoman: (v) => has(WOMEN, v),
};
/** Keeps only voices that exist. */
export function cleanCast(raw: unknown): Partial<FullCast> {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries((Object.keys(VALID) as (keyof FullCast)[]).filter((k) => VALID[k](from[k])).map((k) => [k, from[k]]));
}

/** The book's own voices, with the account's male voice where the book has none yet. */
export function fullCast(book: unknown, accountMan?: unknown): FullCast {
  const own = cleanCast(book);
  const man = own.man ?? cleanCast({ man: accountMan }).man ?? "manly";
  const woman = own.woman ?? "af_heart";
  return {
    narrator: own.narrator ?? "auto",
    man,
    woman,
    otherMan: own.otherMan && own.otherMan !== MEN[man].voice ? own.otherMan : usualOtherMan(man),
    otherWoman: own.otherWoman && own.otherWoman !== woman ? own.otherWoman : usualOtherWoman(woman),
  };
}

/** Changes some voices. The second man and woman follow along unless they were picked by hand. */
export function recast(before: FullCast, change: Partial<FullCast>): FullCast {
  const next: Partial<FullCast> = { ...before, ...change };
  if (!change.otherMan && before.otherMan === usualOtherMan(before.man)) delete next.otherMan;
  if (!change.otherWoman && before.otherWoman === usualOtherWoman(before.woman)) delete next.otherWoman;
  return fullCast(next);
}

/** Raise this when the acting changes, so recordings made the old way are made again. */
const ACTING = 2;
/**
 * Names the voices a recording was made with. When it no longer matches the book, the recording is outdated.
 * The usual voices are left out, so recordings from before they could be chosen still count.
 */
export function madeWith(cast: Cast): string {
  const c = fullCast(cast);
  const extra = [
    c.narrator !== "auto" && c.narrator,
    c.woman !== "af_heart" && `w_${c.woman}`,
    c.otherMan !== usualOtherMan(c.man) && `m2_${c.otherMan}`,
    c.otherWoman !== usualOtherWoman(c.woman) && `w2_${c.otherWoman}`,
  ];
  return [`${ACTING}-${c.man}`, ...extra.filter(Boolean)].join("-");
}
