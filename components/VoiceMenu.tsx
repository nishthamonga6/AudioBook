"use client";
import { AudioLines } from "lucide-react";
import { MEN, OTHER_MEN, WOMEN, type FullCast } from "@/lib/player/cast";
import type { Provider } from "@/lib/player/engine";
import { usePopover } from "./usePopover";

const NAMES: Record<Provider, [string, string]> = {
  elevenlabs: ["ElevenLabs", "Studio actors, uses your credits"],
  studio: ["Expressive", "Free, made on this device"],
  recording: ["Recorded", "Synced to your account, the same on every device"],
  browser: ["Basic", "Your device's built-in voice"],
};

interface Props {
  voices: Provider[];
  current: Provider;
  cast: FullCast;
  /** Reading without internet: the voices cannot be changed there. */
  fixed: boolean;
  disabled: boolean;
  onVoices: (p: Provider) => void;
  onCast: (change: Partial<FullCast>) => void;
}

export function VoiceMenu({ voices, current, cast, fixed, disabled, onVoices, onCast }: Props) {
  const { open, setOpen, box } = usePopover();
  const canAct = !fixed && current !== "elevenlabs";
  const men = Object.entries(OTHER_MEN).filter(([id]) => id !== MEN[cast.man].voice);
  const people: [keyof FullCast, string, [string, string][]][] = [
    ["man", "His voice", Object.entries(MEN).map(([id, m]) => [id, m.name])],
    ["woman", "Her voice", Object.entries(WOMEN)],
    ["otherMan", "Another man", men],
    ["otherWoman", "Another woman", Object.entries(WOMEN).filter(([id]) => id !== cast.woman)],
  ];
  return (
    <div ref={box} className="relative">
      <button disabled={disabled} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Voices: ${NAMES[current][0]}`} className="group inline-flex items-center min-h-11 gap-2 py-2 text-soft hover:text-paper disabled:opacity-35">
        <AudioLines size={16} /><span className="ul">Voices</span>
      </button>
      {open && (
        <div className="absolute bottom-full right-0 mb-3 max-h-[70dvh] w-64 animate-rise overflow-y-auto rounded-xl bg-panel p-4 shadow-2xl shadow-black/60 ring-1 ring-line max-sm:-right-24">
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
              {people.map(([who, name, options]) => (
                <label key={who} className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-xs text-soft">{name}</span>
                  <select value={cast[who]} onChange={(e) => onCast({ [who]: e.target.value })} className="min-h-11 min-w-0 truncate bg-transparent text-right text-sm *:bg-raised">
                    {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                  </select>
                </label>
              ))}
              <p className="mt-2 text-xs leading-relaxed text-soft">For this book, on all your devices. Recordings with the old voices are made again on your computer.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
