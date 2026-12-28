import { nameSpeakers, findCharacters } from "./analysis/characters";
import { analyzeWithRules } from "./analysis/rules";
import { toUnits } from "./analysis/units";

/** Recap, questions and the character map. Everything here only ever gets the chapters somebody has finished. */
export type SmartKind = "recap" | "ask" | "relations";
export const MAX_QUESTION = 300;

export interface MapPerson {
  name: string;
  lines: number;
  /** From the AI: who they are, as far as the reader knows. */
  about?: string;
}
export interface MapLink {
  a: string;
  b: string;
  /** How often they talk to each other. */
  talks: number;
  /** From the AI: what they are to each other. */
  how?: string;
}
export interface CharacterMap {
  people: MapPerson[];
  links: MapLink[];
}
export interface SmartInfo {
  /** Chapters that count: finished, narrated and allowed. */
  chapters: number;
  /** Finished, but left out. */
  skipped: number;
  map: CharacterMap;
  /** Which outside AI would be asked. Null without a key. */
  company: string | null;
  allowed: boolean;
}
export interface SmartAnswer {
  text?: string;
  /** False when the finished chapters do not say. */
  found?: boolean;
  map?: CharacterMap;
}

const MOST = 12;
/** Who speaks and who talks to whom, counted from the text itself. Without AI. */
export function characterMap(texts: string[]): CharacterMap {
  const { characters } = findCharacters(texts);
  const top = characters.slice(0, MOST);
  const names = new Set(top.map((c) => c.name));
  const talks = new Map<string, number>();
  for (const text of texts) {
    const said = nameSpeakers(analyzeWithRules(toUnits(text)), characters, false).filter((s) => s.speaker);
    for (let i = 1; i < said.length; i++) {
      const [a, b] = [said[i - 1], said[i]];
      if (a.speaker === b.speaker || b.paragraph - a.paragraph > 3 || !names.has(a.speaker!) || !names.has(b.speaker!)) continue;
      const pair = [a.speaker!, b.speaker!].sort().join("\n");
      talks.set(pair, (talks.get(pair) ?? 0) + 1);
    }
  }
  const links = [...talks].map(([pair, n]): MapLink => ({ a: pair.split("\n")[0], b: pair.split("\n")[1], talks: n })).sort((x, y) => y.talks - x.talks);
  return { people: top.map(({ name, lines }) => ({ name, lines })), links: links.slice(0, 20) };
}

/** Lays what the AI says over the counted map. Names it made up are left out. */
export function mergeMap(map: CharacterMap, ai: { people?: { name?: unknown; about?: unknown }[]; links?: { a?: unknown; b?: unknown; how?: unknown }[] }): CharacterMap {
  const words = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 160) : undefined);
  const known = new Set(map.people.map((p) => p.name));
  const links = [...map.links];
  for (const l of Array.isArray(ai.links) ? ai.links : []) {
    const how = words(l?.how);
    if (!how || !known.has(l.a as string) || !known.has(l.b as string) || l.a === l.b) continue;
    const at = links.findIndex((x) => (x.a === l.a && x.b === l.b) || (x.a === l.b && x.b === l.a));
    if (at >= 0) links[at] = { ...links[at], how };
    else links.push({ a: l.a as string, b: l.b as string, talks: 0, how });
  }
  const about = new Map((Array.isArray(ai.people) ? ai.people : []).map((p) => [p?.name, words(p?.about)]));
  return { people: map.people.map((p) => (about.get(p.name) ? { ...p, about: about.get(p.name) } : p)), links };
}

export interface Read {
  title: string;
  text: string;
}
const BUDGET = 90_000; // characters, about 22,000 tokens: well inside the free limits
/** The latest chapters whole, and the beginning and end of the older ones, up to a sensible amount. */
export function recentText(chapters: Read[], budget = BUDGET): string {
  const out: string[] = [];
  let left = budget * 0.7;
  let i = chapters.length - 1;
  for (; i >= 0 && (chapters[i].text.length <= left || i === chapters.length - 1); i--) {
    const text = chapters[i].text.slice(-Math.floor(left));
    out.unshift(`## ${chapters[i].title}\n${text}`);
    left -= text.length;
  }
  const older = chapters.slice(0, i + 1);
  const share = Math.floor((budget * 0.3) / Math.max(1, older.length) / 2);
  if (share >= 150) out.unshift(...older.map((c) => `## ${c.title} (excerpt)\n${c.text.length <= share * 2 ? c.text : `${c.text.slice(0, share)} […] ${c.text.slice(-share)}`}`));
  return out.join("\n\n");
}

const COMMON = new Set("the and was were that this with from have has had what who whom whose when where why how did does doing for are you your his her him she they them their there then than into about which will would could should been being not but all any out one two its it is in on at to of a an as by or if so do be he we i me my our us".split(" "));
const terms = (text: string) => (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !COMMON.has(w));
/** The passages that have most to do with a question, in reading order, with the latest part of the story. */
export function passagesFor(question: string, chapters: Read[], budget = BUDGET): string {
  const pieces = chapters.flatMap((c, chapter) => {
    const out: { chapter: number; title: string; text: string }[] = [];
    let text = "";
    for (const p of c.text.split(/\n{2,}/)) {
      text += `${text && "\n\n"}${p}`;
      if (text.length >= 1200) {
        out.push({ chapter, title: c.title, text });
        text = "";
      }
    }
    return text ? [...out, { chapter, title: c.title, text }] : out;
  });
  const asked = [...new Set(terms(question))];
  const lower = pieces.map((p) => p.text.toLowerCase());
  // A rare word says more about where the answer is than one on every page.
  const weight = asked.map((w) => {
    const stem = w.length > 5 ? w.slice(0, -2) : w;
    const hits = lower.filter((t) => t.includes(stem)).length;
    return { stem, value: hits ? Math.log(1 + pieces.length / hits) : 0 };
  });
  const score = lower.map((t) => weight.reduce((n, { stem, value }) => n + (t.includes(stem) ? value : 0), 0));
  const order = pieces.map((_, i) => i).sort((a, b) => score[b] - score[a] || b - a);
  const chosen = new Set<number>();
  let size = 0;
  for (const i of order.flatMap((k) => (score[k] > 0 ? [k, k - 1, k + 1] : [k]))) {
    if (!pieces[i] || chosen.has(i)) continue;
    if (size + pieces[i].text.length > budget) break;
    chosen.add(i);
    size += pieces[i].text.length;
  }
  let title = "";
  return [...chosen].sort((a, b) => a - b).map((i) => {
    const head = pieces[i].title === title ? "" : `## ${(title = pieces[i].title)}\n`;
    return head + pieces[i].text;
  }).join("\n\n");
}
