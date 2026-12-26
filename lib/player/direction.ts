import { speech } from "../analysis/speech";
import type { Mood, Pov, Segment } from "../types";

/** "auto" follows whoever tells the chapter. */
export type NarratorVoice = "auto" | "female" | "male";

/** Instructions for one line: who speaks, and how they say it. */
export interface Direction {
  voice: string;
  speed: number;
  gain: number;
  /** A second voice to lean toward, for its delivery (mostly) and its sound (a little). */
  toward?: string;
  /** Where the breath and sound come from, when that is another voice than `toward`. */
  breath?: string;
  delivery: number;
  timbre: number;
  sound?: Sound;
}

export interface Sound {
  /** Below 1 is deeper, and the speaker sounds bigger. */
  pitch: number;
  /** Extra chest tone, in dB. */
  bass: number;
}

export type ManVoice = "manly" | "husky" | "smooth" | "deep";
/** The choices under "His voice". */
export const MEN: Record<ManVoice, { name: string; voice: string; /** How much of the storyteller's melody he borrows. */ lively?: number; sound?: Sound }> = {
  // Naturally low, so it hardly needs shaping. Too much of the lively melody made him sound girlish.
  manly: { name: "Deep and manly", voice: "am_onyx", lively: 0.35, sound: { pitch: 0.97, bass: 1.5 } },
  husky: { name: "Husky", voice: "am_liam", lively: 0.6, sound: { pitch: 0.97, bass: 1 } },
  smooth: { name: "Smooth", voice: "am_fenrir" },
  deep: { name: "Extra deep", voice: "am_michael", sound: { pitch: 0.86, bass: 3 } },
};

/** The listener's choices. */
export interface Cast {
  narrator: NarratorVoice;
  man: ManVoice;
}

type Manner = "soft" | "loud" | null;
const SOFT = /\b(whisper(?:s|ed)?|murmur(?:s|ed)?|breathe[sd]?|sigh(?:s|ed)?|purr(?:s|ed)?|croon(?:s|ed)?|moan(?:s|ed)?|softly|quietly|gently|hoarsely|under (?:his|her|my) breath)\b/i;
const LOUD = /\b(shout(?:s|ed)?|yell(?:s|ed)?|scream(?:s|ed)?|roar(?:s|ed)?|snarl(?:s|ed)?|growl(?:s|ed)?|bark(?:s|ed)?|snap(?:s|ped)|demand(?:s|ed)?|hiss(?:es|ed)?|spat|spits)\b/i;

/** Reads the words around a spoken line ("she whispered") for how it should sound. */
export function mannerOf(segments: Segment[], index: number): Manner {
  const s = segments[index];
  if (s.pov !== "narrator") {
    for (const tag of [segments[index + 1], segments[index - 1]]) {
      if (tag?.paragraph !== s.paragraph || tag.pov !== "narrator") continue;
      const near = tag.text.slice(0, 80);
      if (SOFT.test(near)) return "soft";
      if (LOUD.test(near)) return "loud";
    }
  }
  return /!["”’]?$/.test(s.text) && s.mood === "dramatic" ? "loud" : null;
}

const WOMAN = { character: "af_bella", narrator: "af_heart" };

// Nicole is recorded close to the microphone, almost whispering. Onyx is low and slow. Bella and
// Fenrir have the widest range, so they push a line toward intensity.
const LEAN: Record<"female" | "male", Record<"close" | "tense" | "intense", string>> = {
  female: { close: "af_nicole", tense: "af_nicole", intense: "af_bella" },
  male: { close: "am_onyx", tense: "am_onyx", intense: "am_fenrir" },
};
/**
 * `delivery` is how far the melody of the voice moves toward the lean voice. The close voices sound
 * intimate but speak rather flat, so in love scenes only their breath (`timbre`) is used, and the
 * melody moves slightly the other way. Measured on test lines, that gives a third more pitch movement.
 */
interface Feeling {
  lean?: "close" | "tense" | "intense";
  delivery: number | Record<"female" | "male", number>;
  timbre: number;
  gain: number;
  /** Slows the line further than the chapter's own rate. */
  pace?: Record<"female" | "male", number>;
}
// The livelier melody makes the female voices speak faster, so they are slowed down more.
// Fenrir rises and falls more than the other men do, and is American like them: a British voice here
// (Fable, before) gives them all a British accent. They borrow that
// melody (not his sound), more of it the stronger the scene.
const LIVELY: Record<Mood, number> = { neutral: 0.7, romantic: 0.95, sensual: 0.75, suspense: 0.6, dramatic: 1.15 };
const LOVE_PACE = { female: 0.8, male: 0.86 };
const FEELING: Record<Mood, Feeling> = {
  neutral: { delivery: 0, timbre: 0, gain: 1 },
  romantic: { lean: "close", delivery: { female: -0.15, male: 0 }, timbre: 0.38, gain: 0.7, pace: LOVE_PACE },
  sensual: { lean: "close", delivery: { female: 0, male: 0 }, timbre: 0.5, gain: 0.7, pace: { female: 0.95, male: 0.97 } },
  suspense: { lean: "tense", delivery: 0.35, timbre: 0.15, gain: 0.88 },
  dramatic: { lean: "intense", delivery: 0.6, timbre: 0.1, gain: 1.15 },
};

/** Romance lingers between lines. Sensual scenes keep moving, with shorter silences that hold the tension. */
export const withScenePauses = (segments: Segment[]): Segment[] =>
  segments.map((s) =>
    s.mood === "romantic"
      ? { ...s, pauseAfterMs: Math.min(3000, Math.round(s.pauseAfterMs * 1.4)) }
      : s.mood === "sensual"
        ? { ...s, pauseAfterMs: Math.min(700, Math.round(s.pauseAfterMs * 0.75)) }
        : s,
  );

export function direct(segments: Segment[], index: number, { narrator, man }: Cast): Direction {
  const s = segments[index];
  const telling = !speech(segments)[index];
  const teller = narrator !== "auto" ? narrator : s.pov === "male" ? "male" : "female";
  const gender = telling || s.pov === "narrator" ? teller : (s.pov as Exclude<Pov, "narrator">);
  // A man who tells his own chapter should sound the same when he speaks in it.
  const voice = gender === "male" ? MEN[man].voice : telling ? WOMAN.narrator : WOMAN.character;
  const feeling = FEELING[s.mood];
  let { lean, timbre, gain } = feeling;
  let delivery = typeof feeling.delivery === "number" ? feeling.delivery : feeling.delivery[gender];
  let speed = s.rate * (feeling.pace?.[gender] ?? 1);
  const manner = mannerOf(segments, index);
  if (manner === "soft") {
    lean = "close";
    delivery = Math.max(delivery, 0.65);
    timbre = Math.max(timbre, 0.35);
    gain = Math.min(gain, 0.78);
    speed *= 0.95;
  } else if (manner === "loud") {
    lean = "intense";
    delivery = Math.max(delivery, 0.6);
    timbre = 0.1;
    gain = 1.3;
    speed *= 1.05;
  }
  const him = gender === "male" ? MEN[man] : undefined;
  const sound = him?.sound;
  let toward = lean && LEAN[gender][lean];
  let breath: string | undefined;
  if (him?.lively) {
    breath = toward === voice ? undefined : toward;
    toward = "am_fenrir";
    delivery = LIVELY[s.mood] * him.lively * (manner === "soft" ? 0.6 : 1);
    if (!breath) timbre = 0;
  }
  return {
    voice,
    speed: Math.min(1.2, Math.max(0.6, speed)),
    gain,
    ...(sound ? { sound } : {}),
    // Leaning a voice toward itself does nothing.
    ...(toward && toward !== voice ? { toward, ...(breath ? { breath } : {}), delivery, timbre } : { delivery: 0, timbre: 0 }),
  };
}
