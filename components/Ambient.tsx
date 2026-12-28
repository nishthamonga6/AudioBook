"use client";
import { Howl } from "howler";
import { useEffect, useRef, useState } from "react";
import { CloudRain, Drama, Flame, Headphones, VolumeOff } from "lucide-react";
import { START, trim } from "@/lib/player/ambience";
import type { Score } from "@/lib/types";
import { usePopover } from "./usePopover";

const SOUNDS = [
  { id: "scene", name: "Match the scene", Icon: Drama },
  { id: "off", name: "Off", Icon: VolumeOff },
  { id: "rain", name: "Rain", Icon: CloudRain },
  { id: "fireplace", name: "Fireplace", Icon: Flame },
  { id: "lofi", name: "Soft lo-fi", Icon: Headphones },
] as const;
export type Sound = (typeof SOUNDS)[number]["id"];

/** Background sound while the book is being read. "Match the scene" plays music for the current scene. */
export function Ambient({ score, playing, sound, onSound: setSound, dim, hushed = false }: { score: Score; playing: boolean; sound: Sound; onSound: (s: Sound) => void; dim: number; hushed?: boolean }) {
  const [volume, setVolume] = useState(START);
  const { open, setOpen, box } = usePopover();
  const [failed, setFailed] = useState(false);
  const howl = useRef<Howl | null>(null);
  const level = useRef(volume * dim);
  const fail = useRef(setSound);
  fail.current = setSound;
  const howlTrim = useRef(1);

  // Every sound belongs to the reading: it starts with the voice and stops with it.
  const track = !playing || sound === "off" || (hushed && sound === "scene") ? null : sound !== "scene" ? sound : `mood-${score}`;
  useEffect(() => {
    level.current = volume * dim;
    howl.current?.volume(level.current * howlTrim.current);
  }, [volume, dim]);
  const live = useRef(playing);
  live.current = playing;

  useEffect(() => {
    if (!track) return;
    const slow = track.startsWith("mood-") ? 2200 : 700;
    const h = new Howl({
      src: [`/ambient/${track}.wav`],
      loop: true,
      volume: 0,
      onloaderror: () => { setFailed(true); fail.current("off"); },
    });
    h.play();
    h.fade(0, level.current * trim(track), slow);
    howlTrim.current = trim(track);
    howl.current = h;
    return () => {
      howl.current = null;
      // Slow when one scene flows into the next, quick when the voice has stopped.
      const out = live.current ? slow : 300;
      h.fade(h.volume(), 0, out);
      setTimeout(() => h.unload(), out + 100);
    };
  }, [track]);

  const { Icon, name } = SOUNDS.find((s) => s.id === sound)!;
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Ambient sound: ${name}`} className={`group inline-flex items-center min-h-11 gap-2 py-2 ${sound === "off" || sound === "scene" ? "text-soft hover:text-paper" : "text-butter"}`}>
        <Icon size={16} /><span className="ul">{sound === "off" || sound === "scene" ? "Ambience" : name}</span>
      </button>
      {open && (
        <div className="absolute bottom-full right-0 mb-3 w-52 animate-rise rounded-xl bg-panel p-4 shadow-2xl shadow-black/60 ring-1 ring-line max-sm:-right-9">
          <ul>
            {SOUNDS.map(({ id, name, Icon }) => (
              <li key={id}>
                <button aria-pressed={sound === id} onClick={() => { setFailed(false); setSound(id); }} className={`group flex w-full items-center min-h-11 gap-3 py-1.5 ${sound === id ? "text-paper" : "text-soft hover:text-paper"}`}>
                  <Icon size={16} /><span className="ul" aria-pressed={sound === id}>{name}</span>
                </button>
              </li>
            ))}
          </ul>
          <input
            type="range" min={0} max={1} step={0.05} value={volume} aria-label="Ambient volume" className="scrub mt-3"
            style={{ "--at": `${volume * 100}%` } as React.CSSProperties}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
          {hushed && sound === "scene" && <p className="mt-2 text-xs text-soft">Quiet for now, so the Basic voice is easy to hear. Pick a sound to turn it on.</p>}
          {!playing && sound !== "off" && <p className="mt-2 text-xs text-soft">Starts when you press play.</p>}
          {failed && <p role="alert" className="mt-2 text-xs text-romantic">That sound did not load.</p>}
        </div>
      )}
    </div>
  );
}
