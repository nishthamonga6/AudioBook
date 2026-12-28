import type { Mood, Pov, Score, Segment, Teller } from "../types";
import { speech } from "./speech";

const FIRST_PERSON = /\b(?:I|I['’](?:m|ve|d|ll)|my|me|myself)\b/;

/**
 * A chapter has one storyteller. Labels made line by line can drift between "narrator", "male" and
 * "female", which would swap the voice mid-story, so the narration follows the AI's
 * answer about the whole chapter, or else the majority of the lines.
 */
export function settleNarrator(segments: Segment[], known?: Teller | null): Segment[] {
  const spoken = speech(segments);
  const told = segments.filter((_, i) => !spoken[i]);
  if (!told.length) return segments;
  const votes = { male: 0, female: 0 };
  for (const s of told) if (s.pov !== "narrator") votes[s.pov]++;
  const firstPerson = told.filter((s) => FIRST_PERSON.test(s.text)).length / told.length > 0.15;
  const cast = votes.male + votes.female;
  const majority: Pov = firstPerson && cast >= Math.max(3, told.length * 0.1) ? (votes.male > votes.female ? "male" : "female") : "narrator";
  const teller: Pov = known ? (known === "none" ? "narrator" : known) : majority;
  return segments.map((s, i) => (spoken[i] || s.pov === teller ? s : { ...s, pov: teller }));
}

const WHO = "(I|he|she|(?:my|the|his|her) \\p{L}+|\\p{Lu}[\\p{L}’'-]+)";
const AFTER_COMMA = new RegExp(`^${WHO} `, "u");
export const VERBS =
  "(?:say|ask|repl(?:y|ie)|answer|whisper|murmur|shout|cr(?:y|ie)|yell|mutter|call|add|tell|told|said|sigh|laugh|snap|continue|breathe|exclaim|insist|demand|beg|scream|agree|admit|repeat|warn|growl|hiss|groan|moan|gasp|bark|mumble|announce|declare|question|interrogate|respond|retort|counter|chuckle|purr|croak|choke|plead|promise|tease|state)\\w*\\b(?! nothing)";
const TAG = new RegExp(`^${WHO} (?:\\w+ly )?${VERBS}`, "u");
/** “Daya says, …” in front of a quote. */
const LEAD = new RegExp(`(?:^|[.!?] )${WHO} (?:\\w+ly )?${VERBS}[^.!?]{0,30}[,:]$`, "u");

/**
 * Puts each quote in one voice, and lets a plain tag right after it decide whose: “…,” I say is the
 * storyteller, “…,” he says is a man.
 */
export function settleQuotes(segments: Segment[], teller?: Teller | null): Segment[] {
  const spoken = speech(segments);
  const out = [...segments];
  for (let i = 0; i < segments.length; ) {
    if (!spoken[i]) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < segments.length && spoken[end] && segments[end].paragraph === segments[i].paragraph && !/^[“"«]/.test(segments[end].text)) end++;
    const tag = segments[end]?.paragraph === segments[i].paragraph && !spoken[end] ? segments[end].text : "";
    const lead = segments[i - 1]?.paragraph === segments[i].paragraph && !spoken[i - 1] ? segments[i - 1].text.match(LEAD)?.[1] : undefined;
    const comma = /,["”»]$/.test(segments[end - 1].text);
    const who = (comma ? tag.match(AFTER_COMMA) : /[?!…—–-]["”»]$/.test(segments[end - 1].text) ? tag.match(TAG) : null)?.[1] ?? lead;
    const said: Pov | null = who === "he" ? "male" : who === "she" ? "female" : who === "I" && teller && teller !== "none" ? teller : null;
    const pov = said ?? segments[i].pov;
    const other = Boolean(who && who !== "I" && pov === teller);
    for (; i < end; i++) if (out[i].pov !== pov || other) out[i] = { ...out[i], pov, ...(other ? { other } : {}) };
  }
  return out;
}

const MOODS: Mood[] = ["sensual", "romantic", "dramatic", "suspense", "neutral"];
const REACH = 900; // characters either side that count as "the same scene", about a minute of listening
const SHORTEST = 700;

/** The mood of the scene around each line, instead of the mood of the line alone. */
export function sceneMoods(segments: Segment[]): Mood[] {
  const middle: number[] = [];
  let at = 0;
  for (const s of segments) {
    middle.push(at + s.text.length / 2);
    at += s.text.length;
  }
  let from = 0;
  const raw = segments.map((_, i): Mood => {
    const score = { sensual: 0, romantic: 0, dramatic: 0, suspense: 0, neutral: 0 };
    while (middle[i] - middle[from] > REACH) from++;
    for (let k = from; k < segments.length && middle[k] - middle[i] <= REACH; k++) {
      const s = segments[k];
      // Plain lines appear in every scene, so they say little about it.
      const weight = s.mood === "neutral" ? 0.3 : s.mood === "sensual" ? 1.2 : 1;
      score[s.mood] += s.text.length * weight * (1 - Math.abs(middle[k] - middle[i]) / (REACH * 1.3));
    }
    return MOODS.reduce((best, m) => (score[m] > score[best] ? m : best), "neutral");
  });

  // Join scraps that are too short to be a scene to the one before them (or after, at the start).
  const runs: { mood: Mood; from: number; to: number; size: number }[] = [];
  raw.forEach((mood, i) => {
    const last = runs.at(-1);
    if (last?.mood === mood) (last.to = i), (last.size += segments[i].text.length);
    else runs.push({ mood, from: i, to: i, size: segments[i].text.length });
  });
  let current = (runs.find((r) => r.size >= SHORTEST) ?? runs[0])?.mood;
  const out: Mood[] = [];
  for (const r of runs) {
    if (r.size >= SHORTEST) current = r.mood;
    for (let i = r.from; i <= r.to; i++) out[i] = current;
  }
  return out;
}

const ACTION =
  /\b(?:guns?|gunshots?|bullets?|shoot(?:s|ing)?|shots?|fired?|firing|trigger|kni(?:fe|ves)|stab(?:s|bed|bing)?|punch(?:es|ed)?|kick(?:s|ed)?|fists?|fight(?:s|ing)?|fought|chas(?:e|ed|ing)|sprint(?:s|ed|ing)?|bolt(?:s|ed)|tackl(?:e|ed|es)|explo(?:de|ded|des|sion)|attack(?:s|ed)?|slams?|slammed|blood|bod(?:y|ies) drop)\b/gi;
const SAD =
  /\b(?:tears?|cry|cries|crying|cried|sob(?:s|bed|bing)?|grief|griev(?:e|ed|ing)|mourn(?:s|ed|ing)?|funeral|grave|heartbroken|heartbreak|miss (?:him|her|them)|lost (?:him|her|them)|alone|ache|aching|broken|goodbye|sorrow|weep(?:s|ing)?|wept)\b/gi;

/** Which music fits each line: the scene's mood, with fights and grief told apart by their words. */
export function scoreScenes(segments: Segment[], scenes = sceneMoods(segments)): Score[] {
  const out: Score[] = [];
  for (let i = 0; i < segments.length; ) {
    let end = i;
    while (end < segments.length && scenes[end] === scenes[i]) end++;
    // Judged in stretches of about a page, so a chase inside a long tense chapter gets its own music.
    for (let a = i; a < end; ) {
      let b = a;
      let text = "";
      while (b < end && text.length < 1500) text += ` ${segments[b++].text}`;
      if (segments.slice(b, end).reduce((n, s) => n + s.text.length, 0) < 700) while (b < end) text += ` ${segments[b++].text}`;
      const per1000 = (re: RegExp) => ((text.match(re)?.length ?? 0) / Math.max(600, text.length)) * 1000;
      const tense = scenes[i] === "suspense" || scenes[i] === "dramatic";
      const track: Score = tense && per1000(ACTION) >= 2.2 ? "action" : (scenes[i] === "dramatic" || scenes[i] === "neutral") && per1000(SAD) >= 2.2 ? "sad" : scenes[i];
      while (a < b) out[a++] = track;
    }
    i = end;
  }
  return out;
}

/** Labels as they should be performed: one storyteller, and plain lines carried by their scene. */
export function perform(segments: Segment[], teller?: Teller | null): Segment[] {
  const settled = settleNarrator(settleQuotes(segments, teller), teller);
  const scenes = sceneMoods(settled);
  return settled.map((s, i) => {
    if (s.mood !== "neutral" || scenes[i] === "neutral") return s;
    // Laughing or crying near a love scene is not part of it.
    if (scenes[i] === "sensual" && s.feel && !["calm", "desire", "tender"].includes(s.feel)) return s;
    const slow = scenes[i] === "sensual" || scenes[i] === "romantic" ? 0.88 : scenes[i] === "suspense" ? 0.94 : 1;
    return { ...s, mood: scenes[i], rate: Math.min(s.rate, slow) };
  });
}
