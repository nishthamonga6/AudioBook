import type { Provider } from "./engine";

/** The kinds of voices somebody can prefer. A recording is not one: it is always used where it fits. */
export const VOICE_TYPES = ["elevenlabs", "studio", "browser"] as const;
export type VoiceType = (typeof VOICE_TYPES)[number];

export type Device = "phone" | "tablet" | "computer";
export function deviceOf(userAgent: string, touchPoints: number): Device {
  if (/iPhone|iPod/i.test(userAgent) || /Android.*Mobile/i.test(userAgent)) return "phone";
  // An iPad says it is a Mac, but only one of them has a touch screen. A Windows laptop may have one too.
  if (/iPad|Android/i.test(userAgent) || (/Macintosh/i.test(userAgent) && touchPoints > 1)) return "tablet";
  return /Mobile/i.test(userAgent) ? "phone" : "computer";
}

export const basicNote = (device: Device) =>
  device === "computer"
    ? "This browser can't make this voice. Open this chapter in Chrome on your laptop to hear the same voice here."
    : `This ${device} can't make this voice. Make this chapter on your laptop to hear the same voice here.`;

interface Situation {
  /** The chapter has a synced recording, and it was made with the voices the book has now. */
  recording: "current" | "outdated" | null;
  /** What this device can do. */
  studio: boolean;
  elevenlabs: boolean;
  /** The account's choice. */
  type?: VoiceType | null;
  /** Picked in the menu during this visit, over the usual order. */
  byHand?: Provider | null;
}
/**
 * The synced recording first, then voices this device can make, and its own basic voice last. ElevenLabs is never
 * chosen by itself: it costs credits, and its people sound different from the ones on the laptop.
 */
export function chooseProvider({ recording, studio, elevenlabs, type, byHand }: Situation): Provider {
  const able: Record<Provider, boolean> = { recording: Boolean(recording), studio, elevenlabs, browser: true };
  if (byHand && able[byHand]) return byHand;
  // An outdated recording still beats a voice that sounds like somebody else entirely.
  if (recording === "current" || (recording && !studio && !(elevenlabs && type === "elevenlabs"))) return "recording";
  if (type && able[type]) return type;
  return studio ? "studio" : "browser";
}
