import { speech } from "../analysis/speech";
import type { Mood, Pov, Segment } from "../types";
import { fullCast, MEN, type Cast, type Sound } from "./cast";
import { heat } from "./heat";

export { madeWith, MEN } from "./cast";
export type { Cast, ManVoice, NarratorVoice } from "./cast";

/** Instructions for one line: who speaks, and how they say it. */
export interface Direction {
  voice: string;
  speed: number;
  gain: number;
  /** A second voice whose way of speaking is borrowed. Its sound never is, or he or she turns into someone else. */
  toward?: string;
  /** How much is borrowed. Below 0 moves away from that way of speaking. */
  delivery: number;
  sound?: Sound;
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

// Bella and Fenrir have the widest range, so borrowing their melody adds feeling. Measured on test
// lines, this stays the same person; mixing in the sound of a breathy voice did not.
const MELODY = { female: "af_bella", male: "am_fenrir" };
interface Feeling {
  /** How much of that melody is borrowed. */
  melody: Record<"female" | "male", number>;
  gain: number;
  /** Borrow from somebody else than MELODY. */
  from?: Partial<Record<"female" | "male", string>>;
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
/**
 * An intimate scene builds: slow and hushed, then quicker, louder and more breathless, then soft again.
 * Measured on test lines: Bella's melody adds nothing to the woman here. Nicole's hush lowers her by three
 * semitones, and moving away from it makes her brighter and more urgent, both still clearly her. For the man
 * Fenrir's melody doubles his range.
 */
function passion(segments: Segment[], index: number): Feeling {
  const { level: scene, after } = heat(segments)[index];
  // What they say to each other carries more than what is told about it.
  const level = !after && speech(segments)[index] ? Math.min(1, scene + 0.2) : scene;
  const pace = after ? 0.88 : mix(0.92, 1.17, level);
  return {
    melody: { female: after ? 0.55 : mix(0.55, -0.35, level), male: after ? 0.12 : mix(0.15, 0.75, level) },
    from: { female: "af_nicole" },
    gain: after ? 0.62 : mix(0.68, 1.22, level),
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

export function direct(segments: Segment[], index: number, cast: Cast): Direction {
  const { narrator, man, woman, otherMan, otherWoman } = fullCast(cast);
  const s = segments[index];
  const telling = !speech(segments)[index];
  const teller = narrator !== "auto" ? narrator : s.pov === "male" ? "male" : "female";
  // A character with a voice of their own keeps it in every chapter.
  const person = !telling && s.speaker && cast.people && Object.hasOwn(cast.people, s.speaker) ? cast.people[s.speaker] : null;
  const gender = person ? (person[1] === "m" ? "male" : "female") : telling || s.pov === "narrator" ? teller : (s.pov as Exclude<Pov, "narrator">);
  // Whoever tells the chapter keeps one voice for all of it, spoken lines included. Only somebody else
  // speaking gets another voice.
  const first = segments.findIndex((x, i) => !speech(segments)[i] && x.pov !== "narrator");
  const own = telling || (cast.people && s.pov === "narrator") || (!s.other && segments[first]?.pov === gender);
  const voice = person ?? (gender === "male" ? (s.other ? otherMan : MEN[man].voice) : own ? woman : otherWoman);
  const feeling = s.mood === "sensual" ? passion(segments, index) : FEELING[s.mood];
  let { gain } = feeling;
  let delivery = feeling.melody[gender];
  let speed = s.rate * (feeling.pace?.[gender] ?? 1);
  const manner = mannerOf(segments, index);
  if (s.mood === "sensual" && manner) {
    // A whisper there is close and slow, and a growl or a demand is low and certain. Neither is a shout.
    const hushed = manner === "soft";
    gain = hushed ? Math.min(gain, 0.75) : Math.max(gain, 1);
    delivery = gender === "male" ? Math.min(delivery, hushed ? 0.15 : 0.35) : hushed ? 0.5 : Math.min(delivery, 0);
    speed *= hushed ? 0.94 : 0.96;
  } else if (manner === "soft") {
    delivery *= 0.6;
    gain = Math.min(gain, 0.78);
    speed *= 0.95;
  } else if (manner === "loud") {
    delivery = Math.max(delivery, gender === "male" ? 0.45 : 0.6);
    gain = 1.3;
    speed *= 1.05;
  }
  const sound = gender === "male" && (person ? person === MEN[man].voice : !s.other) ? MEN[man].sound : undefined;
  const toward = feeling.from?.[gender] ?? MELODY[gender];
  return {
    voice,
    speed: Math.min(1.2, Math.max(0.6, speed)),
    gain,
    ...(sound ? { sound } : {}),
    // Leaning a voice toward itself does nothing.
    ...(toward !== voice && delivery !== 0 ? { toward, delivery } : { delivery: 0 }),
  };
}
