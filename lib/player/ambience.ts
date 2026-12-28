/** Measured loudness of the files (scripts/make-ambient.mjs). They differ a lot, and a suspense track used to drown the voice. */
const LOUDNESS: Record<string, number> = { fireplace: 0.128, lofi: 0.104, rain: 0.158, "mood-action": 0.075, "mood-dramatic": 0.129, "mood-neutral": 0.088, "mood-romantic": 0.128, "mood-sad": 0.12, "mood-sensual": 0.116, "mood-suspense": 0.182 };
const VOICE = 0.09; // how loud a calm line is (see finish() in public/studio-worker.js)
/** Hushed scenes have a softer voice. */
const HUSHED: Record<string, number> = { "mood-romantic": 0.75, "mood-sensual": 0.75, "mood-sad": 0.75, "mood-suspense": 0.9 };
/** With the slider where it starts, everything plays 18 dB below the voice. All the way up it is still 9 dB below. */
export const trim = (track: string) => ((VOICE * 10 ** (-18 / 20)) / (LOUDNESS[track] ?? 0.13) / START) * (HUSHED[track] ?? 1);
export const START = 0.35;
