import type { Segment } from "../types";
import { VERBS as SAID } from "./scenes";
import { speech } from "./speech";
import { toUnits } from "./units";

/** Somebody who speaks in a book. */
export interface Character {
  name: string;
  /** Other ways the book names them: "Sherlock Holmes" for "Holmes". */
  aliases: string[];
  gender: "male" | "female" | null;
  /** How often the book says outright that they speak. */
  lines: number;
}

// What somebody thinks in quotes is theirs as well.
const VERBS = `(?:thought|${SAID})`;
const MR = "Mr|Sir|Lord|Uncle|Father|Brother|King|Prince|Duke|Count|Monsieur";
const MRS = "Mrs|Miss|Ms|Lady|Aunt|Mother|Sister|Queen|Princess|Duchess|Madame|Madam";
const WORD = "\\p{Lu}[\\p{L}’'-]*\\p{L}";
const NAME = `(?:[Tt]he )?((?:(?:${MR}|${MRS}|Dr|Captain|Colonel|Professor|Judge|Doctor)\\b\\.? )?${WORD}(?: ${WORD})?)`;
const SAYS = `(?:\\w+ly )?${VERBS}`;
const AFTER = [new RegExp(`^${NAME} ${SAYS}`, "u"), new RegExp(`^${VERBS} ${NAME}`, "u")];
const BEFORE = new RegExp(`(?:^|[.!?;,] )(?:[Aa]nd |[Bb]ut |[Tt]hen )?${NAME} ${SAYS}[^.!?”"]{0,40}[,:—]$`, "u");
const NOT_NAMES = new Set(
  "He She It They We You I The A An And But Then This That These Those His Her My Our Their Its What When Where Why How Who Which If In On At As So No Yes Not Now Oh Well For From With After Before There Here One Some Someone Somebody Everyone Everybody Nobody Another Again Finally Suddenly Chapter God Even Just Only Still Though While Until Because Or Nor Yet To Of By Is Was".split(" "),
);
const tidy = (raw: string | undefined) => {
  const name = raw?.replace(/[’']s$/, "").trim();
  return name && !NOT_NAMES.has(name.split(" ")[0]) && name.length < 40 ? name : null;
};

type Line = Pick<Segment, "text" | "paragraph">;
/** Runs of lines that belong to one quote, with the words that say who speaks. `who` is a name, "he", "she", "I" or null. */
function quotes(lines: Line[]) {
  const spoken = speech(lines);
  const out: { from: number; to: number; who: string | null }[] = [];
  for (let i = 0; i < lines.length; ) {
    if (!spoken[i]) {
      i++;
      continue;
    }
    let to = i + 1;
    while (to < lines.length && spoken[to] && lines[to].paragraph === lines[i].paragraph && !/^[“"«]/.test(lines[to].text)) to++;
    const same = (k: number) => lines[k]?.paragraph === lines[i].paragraph && !spoken[k];
    const after = same(to) ? lines[to].text : "";
    const before = same(i - 1) ? lines[i - 1].text : "";
    // “Mr. Bennet replied” after a finished sentence is a new sentence about somebody, unless they do the talking.
    const tag = AFTER.map((re) => tidy(after.match(re)?.[1])).find(Boolean) ?? null;
    const plain = after.match(new RegExp(`^(I|he|she)\\b ${SAYS}`))?.[1] ?? after.match(new RegExp(`^${VERBS} (I|he|she)\\b`))?.[1];
    out.push({ from: i, to, who: tag ?? plain ?? tidy(before.match(BEFORE)?.[1]) ?? null });
    i = to;
  }
  return out;
}

const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
const HE = /\b(?:he|him|his|himself)\b/gi;
const SHE = /\b(?:she|her|hers|herself)\b/gi;
const title = (name: string) => (new RegExp(`^(?:${MR})\\b`).test(name) ? "male" : new RegExp(`^(?:${MRS})\\b`).test(name) ? "female" : null);
const MEN = new Set("Adam Alan Albert Alex Alexander Andrew Anthony Arthur Ben Benjamin Bill Bob Brian Charles Charlie Chris Christopher Daniel Dan David Edward Eric Frank Fred George Gilbert Hal Harry Henry Jack Jacob James Jim Joe John Jonathan Joseph Kevin Leo Liam Louis Luke Mark Martin Matthew Max Michael Mike Nathan Nicholas Noah Oliver Oscar Patrick Paul Peter Philip Ralph Richard Robert Ryan Sam Samuel Simon Stephen Steven Theodore Thomas Tim Tom Tony Victor Walter William".split(" "));
const WOMEN = new Set("Abigail Alice Amanda Amelia Amy Anna Anne Barbara Beth Betty Carol Caroline Catherine Charlotte Clara Daisy Diana Dorothy Eleanor Elizabeth Ella Ellen Emily Emma Eva Eve Fanny Florence Grace Hannah Helen Isabella Jane Jenny Jessica Josie Julia Julie Kate Katherine Kitty Laura Lily Lisa Louisa Lucy Lydia Margaret Maria Marilla Mary Mercedes Mina Nancy Nora Olivia Rachel Rose Ruby Ruth Sarah Sophia Sophie Susan Victoria Zoe".split(" "));
const titled = (name: string) => /^(?:Mr|Mrs|Ms|Miss|Dr|Sir|Lord|Lady|Aunt|Uncle|Captain|Colonel|Professor|Judge|Doctor|Madame|Madam|Monsieur)\b/.test(name);
const MOST = 30;

/** Everybody who speaks by name in a book, most talkative first, and who speaks in which chapter. Without AI. */
export function findCharacters(texts: string[]): { characters: Character[]; speakers: string[][] } {
  const chapters = texts.map((text) => {
    const lines = toUnits(text);
    return { lines, said: quotes(lines) };
  });
  const seen = new Map<string, number>();
  for (const { said } of chapters) for (const { who } of said) if (who && who.length > 2 && who !== "she") seen.set(who, (seen.get(who) ?? 0) + 1);

  // "Sherlock Holmes" and "Holmes" are one person when the short name is used on its own as well.
  const alias = new Map<string, string>();
  for (const name of seen.keys()) {
    const parts = name.split(" ");
    if (parts.length < 2) continue;
    // "Mr. Morris" is Morris and "Sir Henry Baskerville" is Sir Henry, but Mrs. Bennet is not Mr. Bennet.
    const start = titled(name) ? parts.slice(0, -1).join(" ") : "";
    if (start.includes(" ") && seen.has(start)) alias.set(name, start);
    else if (titled(name) && title(name) !== "female" && seen.has(parts.slice(1).join(" "))) alias.set(name, parts.slice(1).join(" "));
    if (titled(name)) continue;
    const short = [parts[0], parts.at(-1)!].filter((p) => seen.has(p)).sort((a, b) => seen.get(b)! - seen.get(a)!)[0];
    if (short) alias.set(name, short);
  }
  const real = (name: string) => alias.get(name) ?? name;
  const total = new Map<string, number>();
  for (const [name, n] of seen) total.set(real(name), (total.get(real(name)) ?? 0) + n);
  const names = [...total].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, MOST).map(([name]) => name);

  // Who a name is, from the pronouns around it. In a book full of women every name stands near a "she", so what counts
  // is how a name differs from the rest of the book.
  const near = new Map(names.map((n) => [n, { he: 0, she: 0 }]));
  const all = { he: 0, she: 0 };
  for (const { lines, said } of chapters) {
    const spoken = speech(lines);
    const add = (name: string, text: string, weight: number) => {
      const sum = near.get(name);
      if (sum) (sum.he += weight * count(text, HE)), (sum.she += weight * count(text, SHE));
    };
    lines.forEach(({ text }, i) => {
      if (spoken[i]) return;
      (all.he += count(text, HE)), (all.she += count(text, SHE));
      const here = names.filter((n) => text.includes(n));
      if (here.length === 1) add(here[0], text, 1);
    });
    for (const { to, who } of said) if (who) add(real(who), lines[to]?.text ?? "", 2);
  }
  const whole = texts.join("\n");
  const usual = Math.log2((all.he + 5) / (all.she + 5));
  const genderOf = (name: string): Character["gender"] => {
    const [first] = name.split(" ");
    if (MEN.has(first) || /^(?:Captain|Colonel|Judge)$/.test(first)) return "male";
    if (WOMEN.has(first)) return "female";
    const last = name.split(" ").at(-1)!.replace(/[^\p{L}’'-]/gu, "");
    const mr = whole.match(new RegExp(`\\b(?:${MR})\\b\\.? ${last}\\b`, "gu"))?.length ?? 0;
    const mrs = whole.match(new RegExp(`\\b(?:${MRS})\\b\\.? ${last}\\b`, "gu"))?.length ?? 0;
    const { he, she } = near.get(name)!;
    const lean = Math.log2((he + 2) / (she + 2)) - usual * 0.7 + (titled(name) ? 0 : 2 * Math.log2((mr + 1) / (mrs + 1)));
    return title(name) ?? (Math.abs(lean) < 0.35 ? null : lean > 0 ? "male" : "female");
  };
  const characters = names.map((name): Character => ({
    name,
    aliases: [...alias].filter(([, short]) => short === name).map(([long]) => long),
    gender: genderOf(name),
    lines: total.get(name)!,
  }));
  return { characters, speakers: chapters.map(({ said }) => names.filter((n) => said.some(({ who }) => who && real(who) === n))) };
}

/**
 * Says who speaks each quote. The words around it decide; “he said” means the only man in this conversation; two people
 * taking turns need no names. Anything else stays unnamed, and the narrator reads it unless the AI knew at least
 * whether a man or a woman speaks.
 */
export function nameSpeakers(segments: Segment[], characters: Pick<Character, "name" | "aliases" | "gender">[], trustPov: boolean): Segment[] {
  if (!characters.length) return segments;
  const find = (who: string) => characters.find((c) => c.name === who || c.aliases.includes(who));
  const out = [...segments];
  // Whoever tells the chapter also reads what nobody clearly says.
  const spoken = speech(segments);
  const teller = segments.find((s, i) => !spoken[i] && s.pov !== "narrator")?.pov ?? "narrator";
  let turns: { name: string; paragraph: number }[] = [];
  for (const { from, to, who } of quotes(segments)) {
    const paragraph = segments[from].paragraph;
    const last = turns.at(-1);
    // Two paragraphs of plain narration end a conversation.
    if (last && paragraph - last.paragraph > 3) turns = [];
    let person = who && who !== "I" ? find(who) : undefined;
    if (!person && (who === "he" || who === "she")) {
      const gender = who === "he" ? "male" : "female";
      const near = new Set(turns.slice(-6).filter((t) => find(t.name)?.gender === gender).map((t) => t.name));
      if (near.size === 1) person = find([...near][0]);
    }
    if (!person && !who) {
      if (last?.paragraph === paragraph) person = find(last.name); // the same quote carries on after its tag
      else if (last && paragraph - last.paragraph === 1) {
        const before = turns.slice(-4).findLast((t) => t.name !== last.name);
        const others = new Set(turns.slice(-4).map((t) => t.name));
        if (before && others.size === 2) person = find(before.name);
      }
    }
    if (person) {
      if (last?.paragraph !== paragraph || last.name !== person.name) turns.push({ name: person.name, paragraph });
      for (let i = from; i < to; i++) out[i] = { ...out[i], speaker: person.name, ...(person.gender ? { pov: person.gender } : {}) };
    } else {
      if (last) last.paragraph = Math.max(last.paragraph, last.paragraph === paragraph ? paragraph : 0);
      if (!who && !trustPov) for (let i = from; i < to; i++) out[i] = { ...out[i], pov: teller, other: undefined };
    }
  }
  return out;
}
