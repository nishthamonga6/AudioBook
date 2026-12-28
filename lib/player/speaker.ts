let audio: HTMLAudioElement | null = null;
/** One sound player for the whole visit. An iPhone lets it start by itself once a tap has started it. */
export const speaker = () => (audio ??= new Audio());

// A very short silent clip.
export const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

/** Call this in a tap that leads to sound on the next page. */
export function unlockSpeaker() {
  const player = speaker();
  if (!player.paused) return;
  player.src = SILENCE;
  player.play().catch(() => {});
}
