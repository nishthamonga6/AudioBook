"use client";
import { AudioLines } from "lucide-react";
import { MEN, type Cast, type ManVoice } from "@/lib/player/direction";
import type { Provider } from "@/lib/player/engine";
import { usePopover } from "./usePopover";

const NAMES: Record<Provider, [string, string]> = {
  elevenlabs: ["ElevenLabs", "Studio actors, uses your credits"],
  studio: ["Expressive", "Free, made on this device"],
  recording: ["Recorded", "Made on your computer, the same on every device"],
  browser: ["Basic", "Your device's built-in voice"],
};

interface Props {
  voices: Provider[];
  current: Provider;
  cast: Cast;
  disabled: boolean;
  onVoices: (p: Provider) => void;
  onCast: (change: Partial<Cast>) => void;
}

export function VoiceMenu({ voices, current, cast, disabled, onVoices, onCast }: Props) {
  const { open, setOpen, box } = usePopover();
  const canAct = current === "studio" || (current === "recording" && voices.includes("studio"));
  return (
    <div ref={box} className="relative">
      <button disabled={disabled} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Voices: ${NAMES[current][0]}`} className="group inline-flex items-center min-h-11 gap-2 py-2 text-soft hover:text-paper disabled:opacity-35">
        <AudioLines size={16} /><span className="ul">Voices</span>
      </button>
      {open && (
        <div className="absolute bottom-full right-0 mb-3 w-60 animate-rise rounded-xl bg-panel p-4 shadow-2xl shadow-black/60 ring-1 ring-line max-sm:-right-24">
          <ul className="space-y-1">
            {voices.map((v) => (
              <li key={v}>
                <button aria-pressed={current === v} onClick={() => onVoices(v)} className={`group min-h-11 w-full text-left ${current === v ? "text-paper" : "text-soft hover:text-paper"}`}>
                  <span className="ul" aria-pressed={current === v}>{NAMES[v][0]}</span>
                  <span className="mt-0.5 block text-xs text-soft">{NAMES[v][1]}</span>
                </button>
              </li>
            ))}
          </ul>
          {canAct && (
            <div className="mt-4 flex items-center gap-4 border-t border-line pt-3">
              <span className="text-xs text-soft">Narrator</span>
              {(["auto", "female", "male"] as const).map((n) => (
                <button key={n} aria-pressed={cast.narrator === n} onClick={() => onCast({ narrator: n })} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">{n === "auto" ? "Auto" : n === "female" ? "Woman" : "Man"}</button>
              ))}
            </div>
          )}
          {canAct && (
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-xs text-soft">His voice</p>
              <ul className="mt-1.5 space-y-1.5 pointer-coarse:mt-4 pointer-coarse:space-y-6">
                {(Object.keys(MEN) as ManVoice[]).map((m) => (
                  <li key={m}>
                    <button aria-pressed={cast.man === m} onClick={() => onCast({ man: m })} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">{MEN[m].name}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
