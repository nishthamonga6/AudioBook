import type { Mood, Pov, Segment, Teller } from "../types";
import { feelings } from "./feelings";
import { nameGender } from "./names";
import type { Unit } from "./units";

const words = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "giu");

const MOOD_WORDS: Record<Exclude<Mood, "neutral">, RegExp> = {
  romantic: words(
    "lov(?:e|ed|ing|er|ers)|kiss(?:ed|es|ing)?|heart|hearts|darling|beloved|tender(?:ly|ness)?|sweetheart|embrac(?:e|ed|ing)|ador(?:e|ed|ing)|marry|blush(?:ed|ing)?|longing|held her|held him|held hands|her hand in his|his hand in hers",
  ),
  dramatic: words(
    "scream(?:ed|ing)?|shout(?:ed|ing)?|cried|yell(?:ed|ing)?|slammed|rage|fury|furious|never forgive|betray(?:ed|al)?|sobb(?:ed|ing)|tears|died|dead|death|kill(?:ed)?|war|battle|blood|crash(?:ed)?|explo(?:ded|sion)|how dare",
  ),
  sensual: words(
    "caress(?:ed|ing)?|bare skin|her skin|his skin|desire|breathless|lips|unbutton(?:ed|ing)?|naked|moan(?:s|ed|ing)?|cock|pussy|clit|cum(?:ming)?|nipples?|orgasm|thrust(?:s|ing)?|grind(?:s|ing)?|straddl(?:e|es|ed|ing)|arous(?:ed|al)|inner thighs?|(?:his|her|my) (?:mouth|tongue|hips|thighs?)|passion(?:ate|ately)?|aching|undress(?:ed|ing)?|seduc(?:e|ed|tive)|shiver(?:ed)? against|warm breath",
  ),
  suspense: words(
    "shadows?|dark(?:ness)?|silence|silent|footsteps|creak(?:ed|ing)?|whisper(?:ed)?|froze|frozen|afraid|fear|danger|trembl(?:ed|ing)|locked|hid|hiding|suddenly|behind (?:him|her|them|the door)|stranger|secret|knife|gun|cold sweat|held (?:his|her|my) breath|watching",
  ),
};
const PRIORITY = ["sensual", "romantic", "dramatic", "suspense"] as const;

/** Raise this when the rules change, so chapters done by older rules are done again. */
export const RULES_VERSION = 7;

export const PACE: Record<Mood, { rate: number; pause: number }> = {
  neutral: { rate: 1, pause: 220 },
  romantic: { rate: 0.86, pause: 700 },
  dramatic: { rate: 1.05, pause: 320 },
  sensual: { rate: 0.82, pause: 850 },
  suspense: { rate: 0.9, pause: 600 },
};

function moods(units: Unit[]): Mood[] {
  const texts: string[] = [];
  for (const u of units) texts[u.paragraph] = `${texts[u.paragraph] ?? ""} ${u.text}`;
  const scores = texts.map((t) => PRIORITY.map((m) => t.match(MOOD_WORDS[m])?.length ?? 0));
  const byParagraph = scores.map((own, i): Mood => {
    // A plain paragraph takes the mood of the scene when it has that mood on both sides.
    const total = own.map((n, k) => n + 0.5 * (Math.min(1, scores[i - 1]?.[k] ?? 0) + Math.min(1, scores[i + 1]?.[k] ?? 0)));
    const best = Math.max(...total);
    return best >= 1 ? PRIORITY[total.indexOf(best)] : "neutral";
  });
  return units.map((u) => byParagraph[u.paragraph]);
}

const SAY =
  "said|says|asked|asks|replied|answered|whispered|murmured|shouted|cried|yelled|muttered|called|added|told|sighed|laughed|snapped|continued|breathed|exclaimed|insisted|demanded|begged|screamed|agreed|admitted|repeated|warned|went on";
const NAME = "[A-Z][\\p{L}’'-]+";
const FEMALE = /\b(she|her|hers|herself|mrs|miss|ms|lady|madam|mother|mom|mum|sister|aunt|grandmother|girl|woman|queen|wife|daughter|princess)\b/gi;
const MALE = /\b(he|him|his|himself|mr|sir|lord|father|dad|brother|uncle|grandfather|boy|man|king|husband|son|prince)\b/gi;
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;

/** Guesses each name's gender from the pronouns that follow it. */
function nameGenders(units: Unit[]) {
  const tally = new Map<string, number>();
  for (const u of units) {
    if (u.dialogue) continue;
    const names = new Set(u.text.match(new RegExp(NAME, "gu")) ?? []);
    if (names.size > 2) continue;
    const lean = Math.sign(count(u.text, FEMALE) - count(u.text, MALE));
    for (const n of names) tally.set(n, (tally.get(n) ?? 0) + lean);
  }
  return tally;
}

function speaker(tag: string, names: Map<string, number>): Pov | null {
  const near = tag.slice(0, 90);
  const m =
    near.match(new RegExp(`(?:${SAY})\\s+(?:the\\s+|to\\s+)?(\\p{L}[\\p{L}’'-]*)`, "u")) ??
    near.match(new RegExp(`(\\p{L}[\\p{L}’'-]*)\\s+(?:\\w+ly\\s+)?(?:${SAY})\\b`, "u"));
  if (m) {
    const who = m[1];
    if (count(who, FEMALE)) return "female";
    if (count(who, MALE)) return "male";
    const known = nameGender(who);
    if (known) return known;
    const lean = names.get(who) ?? 0;
    if (lean) return lean > 0 ? "female" : "male";
  }
  const lean = count(near, FEMALE) - count(near, MALE);
  return lean > 0 ? "female" : lean < 0 ? "male" : null;
}

const SAID = new RegExp(`^(?:I\\b(?!['’]?m\\b)|(?:${SAY}) I\\b)`);
const I_LEAD = new RegExp(`\\bI (?:\\w+ly )?(?:${SAY}|say|ask|reply|answer|whisper|murmur|shout|mutter|snap|growl|tell)\\b[^.!?]{0,40}[,:]$`);

/** `teller` is the man or woman who says "I" in this chapter. */
function povs(units: Unit[], teller?: Teller | null): Pov[] {
  const me = teller && teller !== "none" ? teller : null;
  const names = nameGenders(units);
  let mine = false; // the storyteller spoke last
  const turns: Pov[] = []; // who spoke in earlier dialogue paragraphs, for untagged back-and-forth
  const byParagraph = new Map<number, Pov>();
  return units.map((u, i) => {
    if (!u.dialogue) return "narrator";
    const known = byParagraph.get(u.paragraph);
    if (known) return known;
    const inParagraph = (step: 1 | -1) => {
      for (let k = i + step; units[k]?.paragraph === u.paragraph; k += step) if (!units[k].dialogue) return units[k].text;
      return "";
    };
    const last = turns.at(-1);
    const [after, before] = [inParagraph(1), inParagraph(-1)];
    const byMe = me !== null && (SAID.test(after) || (!after && I_LEAD.test(before)));
    const named = byMe ? me : (speaker(after, names) ?? speaker(before, names));
    // Nobody is named: people take turns, and in a story told by "I" one of the two is the storyteller.
    const turn = named === null && me !== null && last ? (mine ? turns.findLast((_, k) => k < turns.length - 1) ?? (me === "male" ? "female" : "male") : me) : null;
    mine = byMe || (turn !== null && !mine);
    const guess =
      named ??
      turn ??
      (last === "male" ? "female" : last === "female" ? "male" : "narrator");
    byParagraph.set(u.paragraph, guess);
    if (guess !== "narrator") turns.push(guess);
    return guess;
  });
}

/** Small changes per line, so a scene breathes instead of ticking along at one speed. */
function shape(text: string) {
  if (/(?:…|\.\.\.)["”’]?$/.test(text)) return { rate: -0.06, pause: 300 };
  if (/!["”’]?$/.test(text)) return { rate: 0.05, pause: 60 };
  if (text.split(" ").length <= 4) return { rate: -0.05, pause: 180 }; // short lines land harder when they hang
  return { rate: 0, pause: 0 };
}

/** Word rules only. Used without an AI key, and to fill any gap an AI answer leaves. */
export function analyzeWithRules(units: Unit[], teller?: Teller | null): Segment[] {
  const mood = moods(units);
  const pov = povs(units, teller);
  const feel = feelings(units.map((u, i) => ({ ...u, mood: mood[i] })));
  return units.map((u, i) => {
    const pace = PACE[mood[i]];
    const endsParagraph = units[i + 1]?.paragraph !== u.paragraph;
    const midSentence = /[,;:–—-]["”»]?$/.test(u.text);
    return {
      text: u.text,
      paragraph: u.paragraph,
      pov: pov[i],
      mood: mood[i],
      ...feel[i],
      rate: Math.min(1.15, Math.max(0.8, pace.rate + shape(u.text).rate)),
      pauseAfterMs: midSentence ? 90 : pace.pause + shape(u.text).pause + (endsParagraph ? 350 : 0),
    };
  });
}

const EXPLICIT = words(
  "sex(?! ?-?(?:traffick|offend|ring))|sexual(?:ly)?|orgasm(?:s|ed)?|penis|vagina|clit|cock|pussy|cum(?:ming)?|nipples?|erection|thrust(?:s|ing)? into|naked|nude|moan(?:s|ed|ing)?|undress(?:ed|ing)|intercourse|made love|making love|rap(?:e|ed|ing)|molest(?:ed|ing)?",
);
const TEEN = "(?:1[2-7]|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const UNDER_18 = "(?:[1-9]|1[0-7]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const IS = "(?:i am|i['’]m|she is|she['’]s|he is|he['’]s|(?:she|he|i) (?:was|turned|had turned|had just turned)|(?:she|he)['’]s only|(?:she|he) (?:is|was) only|just turned)";
const NOT_A_UNIT = "(?=\\s*(?:[.,;!?”\"]|and\\b|but\\b|$))";
/** A stated teenage age. Counts anywhere in the chapter, because the scene may come much later. */
const TEEN_AGE = words(`(?<![-–])${TEEN}[- ]years?[- ]old|aged ${TEEN}|${IS} ${TEEN}${NOT_A_UNIT}`);
/** Any other sign of someone young. Counts only inside a sexual scene. */
const YOUNG = words(
  `(?<![-–])${UNDER_18}[- ]years?[- ]olds?|aged ${UNDER_18}|${IS} ${UNDER_18}${NOT_A_UNIT}|under-?age|child|children|kids?|minors|a minor|schoolgirls?|schoolboys?|preteens?|teenage[rd]?s?|teens?|(?:the|a|this|that) (?:\\w+ )?little (?:girl|boy)|high[- ]schooler`,
);
const FIGURATIVE = /(?:\blike|\bas|\bthan) (?:an? |some |my |your )?(?:\w+ )?$|\b(?:not|no longer|isn['’]t|wasn['’]t) an? $/i;
/** Names adults call each other: "a good little girl", "being a bad little girl". */
const PET_NAME = /^(?:the|a|this|that) (?:good|bad|silly|naughty|dirty|filthy) little/i;
const MEMORY = /\b(?:when|since|until|before|after) (?:i|he|she|we|they)\b[^.!?]{0,40}$/i;
const LOOKING_BACK = /^[- ](?:self|brain|mind|memory)/i;
const NEAR = 300;

/** Paragraphs without a single explicit word. */
export const plainPart = (text: string) => text.split(/\n{2,}/).filter((p) => !p.match(EXPLICIT)).join("\n\n");

/** Two explicit words close by make a scene; a single one is only a mention. For the account's 18+ setting. */
export function isMature(text: string) {
  const at = [...text.matchAll(EXPLICIT)].map((m) => m.index);
  return at.some((e, i) => i > 0 && e - at[i - 1] <= NEAR);
}

/**
 * True when a sexual scene appears to involve someone under 18. Such a chapter is not narrated unless a
 * careful AI read of all of it finds a false alarm.
 * Adult scenes pass, including in books where children appear elsewhere in the plot.
 */
export function sexualisesMinors(text: string) {
  const explicit = [...text.matchAll(EXPLICIT)].map((m) => m.index);
  if (explicit.length < 2) return false;
  // Two explicit words close by make a scene; a single one is only a mention.
  const inScene = (at: number) => explicit.filter((e) => Math.abs(e - at) <= NEAR).length >= 2;
  const figurative = (at: number) => FIGURATIVE.test(text.slice(Math.max(0, at - 40), at));

  for (const m of text.matchAll(TEEN_AGE)) {
    const end = m.index + m[0].length;
    if (figurative(m.index) || LOOKING_BACK.test(text.slice(end, end + 10))) continue;
    if (inScene(m.index) || !MEMORY.test(text.slice(Math.max(0, m.index - 60), end))) return true;
  }
  for (const m of text.matchAll(YOUNG)) {
    if (inScene(m.index) && !figurative(m.index) && !PET_NAME.test(m[0])) return true;
  }
  return false;
}

/** A young person is mentioned around sexual content, or a teenage age is stated: ask the AI before reading. */
export function needsCarefulCheck(text: string) {
  const explicit = [...text.matchAll(EXPLICIT)].map((m) => m.index);
  if (explicit.length < 2) return false;
  const real = (m: RegExpExecArray) => !FIGURATIVE.test(text.slice(Math.max(0, m.index - 40), m.index)) && !PET_NAME.test(m[0]);
  return (
    [...text.matchAll(TEEN_AGE)].some(real) ||
    [...text.matchAll(YOUNG)].some((m) => real(m) && explicit.some((e) => Math.abs(e - m.index) <= 1200))
  );
}
