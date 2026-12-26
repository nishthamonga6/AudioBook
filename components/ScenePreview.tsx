"use client";
import { useEffect, useState } from "react";
import type { Mood, Pov } from "@/lib/types";
import { label, MOOD_COLOR } from "./mood";
import { Wave } from "./Wave";

const LINES: { text: string; pov: Pov; mood: Mood }[] = [
  { text: "The lighthouse had been dark for eleven years.", pov: "narrator", mood: "neutral" },
  { text: "“Then who,” she whispered, “is turning the lamp?”", pov: "female", mood: "suspense" },
  { text: "Behind them, the door closed by itself.", pov: "narrator", mood: "suspense" },
  { text: "“Run!” he shouted. “Leave the boat, just run!”", pov: "male", mood: "dramatic" },
  { text: "They did not stop until the harbour, and by then she was holding his hand.", pov: "narrator", mood: "romantic" },
  { text: "“You can let go now,” he said. She did not.", pov: "male", mood: "romantic" },
];

/** Shows what the app does with a page: one line at a time, each with its own voice and mood. */
export function ScenePreview() {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAt((n) => (n + 1) % LINES.length), 1400 + LINES[at].text.length * 28);
    return () => clearTimeout(t);
  }, [at]);
  return (
    <section aria-label="Example of a narrated scene" className="animate-rise rounded-2xl bg-panel p-6 sm:p-9" style={{ animationDelay: "0.12s" }}>
      <ol className="space-y-5">
        {LINES.map((l, i) => {
          const on = i === at;
          return (
            <li key={i} className="grid grid-cols-[4.75rem_1fr] gap-4 transition-opacity duration-500" style={{ opacity: on ? 1 : 0.42 }}>
              <span className="flex items-center gap-1.5 self-start pt-1.5 text-xs" style={{ color: on ? MOOD_COLOR[l.mood] : undefined }}>
                {on ? <Wave active /> : <span className="w-4" />}
                {label(l.pov)}
              </span>
              <p className="font-read text-lg leading-snug">{l.text}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-8 flex items-center gap-2 border-t border-line pt-4 text-sm text-soft">
        <span className="size-2 rounded-full transition-colors duration-500" style={{ background: MOOD_COLOR[LINES[at].mood] }} />
        {label(LINES[at].mood)} scene
      </p>
    </section>
  );
}
