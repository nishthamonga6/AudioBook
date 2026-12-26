import { speech } from "../analysis/speech";
import type { Mood, Pov, Segment } from "../types";
import { heat } from "./heat";

/** "auto" follows whoever tells the chapter. */
export type NarratorVoice = "auto" | "female" | "male";

/** Instructions for one line: who speaks, and how they say it. */
export interface Direction {
  voice: string;
  speed: number;
  gain: number;
  /** A second voice whose way of speaking is borrowed. Its sound never is, or he or she turns into someone else. */
  toward?: string;
  delivery: number;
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
export const MEN: Record<ManVoice, { name: string; voice: string; sound?: Sound }> = {
  // Naturally low, so it hardly needs shaping. Too much of the lively melody made him sound girlish.
  manly: { name: "Deep and manly", voice: "am_onyx", sound: { pitch: 0.97, bass: 1.5 } },
  husky: { name: "Husky", voice: "am_liam", sound: { pitch: 0.97, bass: 1 } },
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

const WOMAN = { teller: "af_heart", other: "af_bella" };
/** Another man, in a chapter told by him. */
const otherMan = (man: ManVoice) => (MEN[man].voice === "am_michael" ? "am_fenrir" : "am_michael");

// Bella and Fenrir have the widest range, so borrowing their melody adds feeling. Measured on test
// lines, this stays the same person; mixing in the sound of a breathy voice did not.
const MELODY = { female: "af_bella", male: "am_fenrir" };
interface Feeling {
  /** How much of that melody is borrowed. */
  melody: Record<"female" | "male", number>;
  gain: number;
  /** Slows the line further than the chapter's own rate. */
  pace?: Record<"female" | "male", number>;
}
const FEELING: Record<Exclude<Mood, "sensual">, Feeling> = {
  neutral: { melody: { female: 0, male: 0.25 }, gain: 1 },
  romantic: { melody: { female: 0.25, male: 0.33 }, gain: 0.75, pace: { female: 0.84, male: 0.86 } },
  suspense: { melody: { female: 0.2, male: 0.2 }, gain: 0.88 },
  dramatic: { melody: { female: 0.6, male: 0.4 }, gain: 1.15 },
};

const mix = (from: number, to: number, at: number) => from + (to - from) * at;
/** An intimate scene builds: slow and hushed, then quicker, louder and more breathless, then soft again. */
function passion(segments: Segment[], index: number): Feeling {
  const { level, after } = heat(segments)[index];
  const pace = after ? 0.9 : mix(0.95, 1.14, level);
  return {
    melody: { female: mix(0.2, 0.6, level), male: mix(0.28, 0.55, level) },
    gain: after ? 0.68 : mix(0.74, 1.05, level),
    pace: { female: pace, male: pace },
  };
}

/** Romance lingers between lines. Intimate scenes keep moving, hardly pause near the peak, and rest after it. */
export const withScenePauses = (segments: Segment[]): Segment[] =>
  segments.map((s, i) =>
    s.mood === "romantic"
      ? { ...s, pauseAfterMs: Math.min(3000, Math.round(s.pauseAfterMs * 1.4)) }
      : s.mood === "sensual"
        ? { ...s, pauseAfterMs: heat(segments)[i].after ? 900 : Math.min(700, Math.round(s.pauseAfterMs * mix(0.75, 0.3, heat(segments)[i].level))) }
        : s,
  );

export function direct(segments: Segment[], index: number, { narrator, man }: Cast): Direction {
  const s = segments[index];
  const telling = !speech(segments)[index];
  const teller = narrator !== "auto" ? narrator : s.pov === "male" ? "male" : "female";
  const gender = telling || s.pov === "narrator" ? teller : (s.pov as Exclude<Pov, "narrator">);
  // Whoever tells the chapter keeps one voice for all of it, spoken lines included. Only somebody else
  // speaking gets another voice.
  const first = segments.findIndex((x, i) => !speech(segments)[i] && x.pov !== "narrator");
  const own = telling || (!s.other && segments[first]?.pov === gender);
  const voice = gender === "male" ? (s.other ? otherMan(man) : MEN[man].voice) : own ? WOMAN.teller : WOMAN.other;
  const feeling = s.mood === "sensual" ? passion(segments, index) : FEELING[s.mood];
  let { gain } = feeling;
  let delivery = feeling.melody[gender];
  let speed = s.rate * (feeling.pace?.[gender] ?? 1);
  const manner = mannerOf(segments, index);
  if (manner === "soft") {
    delivery *= 0.6;
    gain = Math.min(gain, 0.78);
    speed *= 0.95;
  } else if (manner === "loud") {
    delivery = Math.max(delivery, gender === "male" ? 0.45 : 0.6);
    gain = 1.3;
    speed *= 1.05;
  }
  const sound = gender === "male" && !s.other ? MEN[man].sound : undefined;
  const toward = MELODY[gender];
  return {
    voice,
    speed: Math.min(1.2, Math.max(0.6, speed)),
    gain,
    ...(sound ? { sound } : {}),
    // Leaning a voice toward itself does nothing.
    ...(toward !== voice && delivery > 0 ? { toward, delivery } : { delivery: 0 }),
  };
}
