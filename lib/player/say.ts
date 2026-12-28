import { pickVoices } from "./voices";

/** Says one word with the device's own voice, American where it has one. Call it in a tap. False when it cannot. */
export function sayWord(word: string): boolean {
  if (typeof speechSynthesis === "undefined") return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  const { voice } = pickVoices(speechSynthesis.getVoices(), "en").female;
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? "en-US";
  u.rate = 0.85;
  speechSynthesis.speak(u);
  speechSynthesis.resume();
  return true;
}
