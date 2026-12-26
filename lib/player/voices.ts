import type { Pov } from "../types";

const FEMALE =
  /\b(female|woman|samantha|karen|moira|tessa|serena|kate|zoe|ava|allison|susan|fiona|victoria|veena|nicky|joelle|noelle|isha|lekha|tara|zira|jenny|aria|hazel|libby|sonia|michelle|ana|emma|heera|swara|neerja|clara|natasha|kalpana)\b/i;
const MALE =
  /\b(male|man|daniel|alex|tom|oliver|aaron|rishi|arthur|gordon|evan|nathan|lee|jamie|aman|david|mark|guy|ryan|george|james|christopher|eric|brian|andrew|ravi|madhur|prabhat|hemant|william|liam)\b/i;
const GOOD = /natural|premium|enhanced|neural|google|siri/i;
// macOS ships joke and 1990s robot voices that would otherwise be picked.
const NOVELTY =
  /albert|fred|kathy|ralph|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;

/** Robotic, but American men. A Mac often has no other, and the listener finds British ones hard to follow. */
const SPARE_MEN = /^(reed|eddy|rocko|fred|ralph)\b/i;
const american = (v: SpeechSynthesisVoice) => /^en[-_]us/i.test(v.lang);

export function textLanguage(sample: string) {
  if (/[\u0900-\u097F]/.test(sample)) return "hi";
  return "en";
}

export type VoiceSet = Record<Pov, { voice: SpeechSynthesisVoice | null; pitch: number }>;

/** Picks three different system voices where the device has them, and leans on pitch where it does not. */
export function pickVoices(all: SpeechSynthesisVoice[], lang: string): VoiceSet {
  const inLang = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
  const serious = inLang.filter((v) => !NOVELTY.test(v.name));
  const us = serious.filter(american);
  const pool = (us.length ? us : serious.length ? serious : inLang)
    .map((v) => ({ v, score: (GOOD.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map(({ v }) => v);
  const women = pool.filter((v) => FEMALE.test(v.name));
  const men = pool.filter((v) => MALE.test(v.name) && !FEMALE.test(v.name));
  const female = women[0] ?? null;
  // With any American voice around, a British man is never used: a lowered American voice reads him instead.
  const male = men[0] ?? inLang.find((v) => american(v) && SPARE_MEN.test(v.name)) ?? null;
  const narrator = pool.find((v) => v !== female && v !== male) ?? female ?? male;
  return {
    narrator: { voice: narrator, pitch: 1 },
    female: { voice: female ?? narrator, pitch: female ? 1 : 1.25 },
    male: { voice: male ?? narrator, pitch: male ? 1 : 0.75 },
  };
}
