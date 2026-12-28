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
export const WOMEN: Record<string, string> = { af_heart: "Heart", af_bella: "Bella", af_nicole: "Nicole, always hushed", af_sarah: "Sarah", af_aoede: "Aoede", af_kore: "Kore", af_nova: "Nova" };
export const OTHER_MEN: Record<string, string> = { am_michael: "Michael", am_fenrir: "Fenrir", am_liam: "Liam", am_onyx: "Onyx", am_puck: "Puck", am_echo: "Echo", am_eric: "Eric" };
export const isVoice = (id: unknown): id is string => has(WOMEN, id) || has(OTHER_MEN, id);
export const voiceName = (id: string) => (WOMEN[id] ?? OTHER_MEN[id]).split(",")[0];

/** The voices of one book. */
export interface FullCast {
  narrator: NarratorVoice;
  man: ManVoice;
  woman: string;
  /** Another man, in a chapter told by him, and another woman in a chapter told by her. */
  otherMan: string;
  otherWoman: string;
  /** The voice of each character with a name, when the book has a full cast. Everybody else falls back to the voices above. */
  people?: Record<string, string>;
}
export type Cast = Pick<FullCast, "narrator" | "man"> & Partial<FullCast>;

/** Two people in one conversation must never share a voice. */
export const usualOtherMan = (man: ManVoice) => (MEN[man].voice === "am_michael" ? "am_fenrir" : "am_michael");
export const usualOtherWoman = (woman: string) => (woman === "af_bella" ? "af_heart" : "af_bella");

const has = (table: object, key: unknown): key is string => typeof key === "string" && Object.hasOwn(table, key);
const VALID: { [K in keyof Omit<FullCast, "people">]-?: (v: unknown) => boolean } = {
  narrator: (v) => v === "auto" || v === "female" || v === "male",
  man: (v) => has(MEN, v),
  woman: (v) => has(WOMEN, v),
  otherMan: (v) => has(OTHER_MEN, v),
  otherWoman: (v) => has(WOMEN, v),
};
/** Keeps only voices that exist. */
export function cleanCast(raw: unknown): Partial<FullCast> {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries((Object.keys(VALID) as (keyof typeof VALID)[]).filter((k) => VALID[k](from[k])).map((k) => [k, from[k]]));
}

/** The book's own voices, with the account's male voice where the book has none yet. */
export function fullCast(book: unknown, accountMan?: unknown, people?: Record<string, string>): FullCast {
  const own = cleanCast(book);
  const man = own.man ?? cleanCast({ man: accountMan }).man ?? "manly";
  const woman = own.woman ?? "af_heart";
  return {
    narrator: own.narrator ?? "auto",
    man,
    woman,
    otherMan: own.otherMan && own.otherMan !== MEN[man].voice ? own.otherMan : usualOtherMan(man),
    otherWoman: own.otherWoman && own.otherWoman !== woman ? own.otherWoman : usualOtherWoman(woman),
    ...(people ? { people } : {}),
  };
}

/** Changes some voices. The second man and woman follow along unless they were picked by hand. */
export function recast(before: FullCast, change: Partial<FullCast>): FullCast {
  const next: Partial<FullCast> = { ...before, ...change };
  if (!change.otherMan && before.otherMan === usualOtherMan(before.man)) delete next.otherMan;
  if (!change.otherWoman && before.otherWoman === usualOtherWoman(before.woman)) delete next.otherWoman;
  return fullCast(next, undefined, before.people);
}

type Role = Exclude<keyof FullCast, "narrator" | "people">;
export const ROLES: { role: Role; name: string; pov: "male" | "female"; other?: boolean }[] = [
  { role: "man", name: "His voice", pov: "male" },
  { role: "woman", name: "Her voice", pov: "female" },
  { role: "otherMan", name: "Another man", pov: "male", other: true },
  { role: "otherWoman", name: "Another woman", pov: "female", other: true },
];
/** What can be picked for a role: [id, name]. The other man is never the man himself. */
export function roleOptions(cast: FullCast, role: Role): [string, string][] {
  if (role === "man") return Object.entries(MEN).map(([id, m]) => [id, m.name]);
  if (role === "otherMan") return Object.entries(OTHER_MEN).filter(([id]) => id !== MEN[cast.man].voice);
  return Object.entries(WOMEN).filter(([id]) => role === "woman" || id !== cast.woman);
}

/** A short fingerprint. */
function short(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Raise this when the acting changes, so recordings made the old way are made again. */
const ACTING = 2;
/**
 * Names the voices a recording was made with. When it no longer matches the book, the recording is outdated.
 * The usual voices are left out, so recordings from before they could be chosen still count.
 * `speakers` are the characters in this chapter: changing somebody else's voice does not touch it.
 */
export function madeWith(cast: Cast, speakers: string[] = []): string {
  const c = fullCast(cast);
  const heard = speakers.flatMap((name) => (cast.people && Object.hasOwn(cast.people, name) ? [`${name}=${cast.people[name]}`] : []));
  const extra = [
    c.narrator !== "auto" && c.narrator,
    c.woman !== "af_heart" && `w_${c.woman}`,
    c.otherMan !== usualOtherMan(c.man) && `m2_${c.otherMan}`,
    c.otherWoman !== usualOtherWoman(c.woman) && `w2_${c.otherWoman}`,
    cast.people && `p${short(heard.sort().join())}`,
  ];
  return [`${ACTING}-${c.man}`, ...extra.filter(Boolean)].join("-");
}

/** Somebody on the Cast page. */
export interface Person {
  name: string;
  gender: "male" | "female" | null;
  lines: number;
  voice: string;
}
/**
 * A different voice for everybody, as far as they go, the most talkative first. In a story told by "I" the two leads
 * get the voices of the storytellers, because they are probably the same people. Otherwise the narrator's voice is
 * nobody else's.
 */
export function castPeople<P extends Omit<Person, "voice">>(people: P[], cast: FullCast, firstPerson: boolean): (P & { voice: string })[] {
  const narrator = cast.narrator === "male" ? MEN[cast.man].voice : cast.woman;
  const line = (all: string[], lead: string) => [...(firstPerson || lead !== narrator ? [lead] : []), ...all.filter((v) => v !== lead && v !== narrator && v !== "af_nicole")];
  const pool = { female: line(Object.keys(WOMEN), cast.woman), male: line(Object.keys(OTHER_MEN), MEN[cast.man].voice) };
  const next = { female: 0, male: 0 };
  return people.map((p) => ({ ...p, voice: p.gender ? pool[p.gender][next[p.gender]++ % pool[p.gender].length] : narrator }));
}

const COLORS = ["#ff8fa3", "#6fc3df", "#f6d365", "#8fd694", "#c792ea", "#ff9b54", "#7fd1c0", "#e6a4d0", "#9fb4ff", "#d9c27a"];
/** The first ten characters all look different. */
export const personColor = (index: number) => COLORS[index % COLORS.length];
