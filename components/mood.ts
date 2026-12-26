import type { Mood, Pov } from "@/lib/types";

export const MOOD_COLOR: Record<Mood, string> = {
  neutral: "var(--color-neutral-mood)",
  romantic: "var(--color-romantic)",
  dramatic: "var(--color-dramatic)",
  sensual: "var(--color-sensual)",
  suspense: "var(--color-suspense)",
};
export const label = (s: string) => s[0].toUpperCase() + s.slice(1);
export const VOICES: { pov: Pov; name: string }[] = [
  { pov: "narrator", name: "Narrator" },
  { pov: "female", name: "Female" },
  { pov: "male", name: "Male" },
];
