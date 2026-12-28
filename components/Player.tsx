"use client";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import type { FullCast } from "@/lib/player/cast";
import type { NarrationEngine, PlayerState, Provider } from "@/lib/player/engine";
import { studioProgress } from "@/lib/player/studio";
import { clock } from "@/lib/timeline";
import type { Score, Segment } from "@/lib/types";
import { Ambient, type Sound } from "./Ambient";
import { label, VOICES } from "./mood";
import { VoiceMenu } from "./VoiceMenu";
import { Wave } from "./Wave";

interface Props {
  /** A phone or tablet. */
  handheld: boolean;
  engine: NarrationEngine | null;
  state: PlayerState;
  segment: Segment | undefined;
  tone: string;
  score: Score;
  sound: Sound;
  onSound: (s: Sound) => void;
  /** Turned down by the bedtime mode, 0 to 1. */
  dim: number;
  voices: Provider[];
  cast: FullCast;
  fixed: boolean;
  castHref?: string;
  /** The character who is talking. */
  speaker: { name: string; color: string } | null;
  /** Shown while the basic voice reads because this device cannot do better. */
  note: string | null;
  onVoices: (p: Provider) => void;
  onCast: (change: Partial<FullCast>) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}
const SPEEDS = [0.75, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2];

export function Player({ engine, state, handheld, segment, tone, score, sound, onSound, dim, voices, cast, fixed, castHref, speaker, note, onVoices, onCast, hasPrevious, hasNext, onPrevious, onNext }: Props) {
  const off = !engine;
  const loaded = useSyncExternalStore(studioProgress.subscribe, studioProgress.get, () => null);
  const waiting = state.provider === "studio" && loaded !== null && state.status !== "idle";
  const playing = state.status === "playing";
  // Music waits for the first spoken word, then carries on through the short gaps between lines.
  const [heard, setHeard] = useState(false);
  useEffect(() => {
    if (state.status !== "loading") setHeard(state.status === "playing");
  }, [state.status]);
  const total = engine?.timeline.total ?? 0;
  const at = engine?.seconds ?? 0;
  const icon = "grid size-11 place-items-center text-soft transition-colors hover:text-paper disabled:opacity-35 disabled:hover:text-soft";
  return (
    <section
      aria-label="Audio player"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-raised pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 sm:pl-8 sm:pr-8 lg:left-[17.5rem]"
      style={{ "--tone": tone } as CSSProperties}
    >
      {waiting && !state.notice && (
        <p role="status" className="absolute inset-x-0 bottom-full bg-panel px-5 py-2.5 text-center text-sm">
          {loaded > 0 && loaded < 100 ? `Getting the expressive voices: ${loaded}% of 325 MB. The basic voice reads this chapter; pause and play again once they are here.` : "Waking up the expressive voices…"}
        </p>
      )}
      {state.notice && (
        <p role="status" className="absolute inset-x-0 bottom-full flex items-center justify-center gap-3 bg-panel px-5 py-2.5 text-center text-sm">
          {state.notice}
          <button onClick={() => engine?.dismissNotice()} aria-label="Dismiss" className="-my-3 grid size-11 shrink-0 place-items-center text-soft hover:text-paper"><X size={15} /></button>
        </p>
      )}
      {note && !waiting && !state.notice && <p role="status" className="absolute inset-x-0 bottom-full bg-panel px-5 py-2.5 text-center text-sm">{note}</p>}
      <div className="flex items-center gap-3 text-xs tabular-nums text-soft">
        <span className="w-10">{clock(at)}</span>
        <input
          type="range"
          className="scrub"
          min={0}
          max={Math.max(1, Math.floor(total))}
          value={Math.floor(at)}
          disabled={off}
          onChange={(e) => engine?.seek(Number(e.target.value))}
          aria-label="Position in chapter"
          aria-valuetext={`${clock(at)} of ${clock(total)}`}
          style={{ "--at": `${total ? (at / total) * 100 : 0}%` } as CSSProperties}
        />
        <span className="w-10 text-right">{clock(total)}</span>
      </div>

      <div className="grid grid-cols-2 items-center gap-y-1 sm:grid-cols-[1fr_auto_1fr]">
        <div className="col-span-2 flex items-center justify-center gap-4 text-xs sm:col-span-1 sm:justify-start">
          {speaker && (
            <span data-speaker={speaker.name} className="inline-flex min-w-0 items-center gap-1.5 font-medium" style={{ color: speaker.color }}>
              <Wave active={playing} /><span className="max-w-40 truncate">{speaker.name}</span><span className="sr-only"> is talking</span>
            </span>
          )}
          {!speaker && VOICES.map(({ pov, name }) => {
            const on = segment?.pov === pov;
            return (
              <span key={pov} data-voice={pov} data-on={on || undefined} className="inline-flex items-center gap-1.5 transition-colors duration-300" style={{ color: on ? tone : "#8b8e98" }}>
                {on && <Wave active={playing} />}
                {name}
                {on && <span className="sr-only"> voice is active</span>}
              </span>
            );
          })}
          {segment && (
            <span data-mood={segment.mood} className="inline-flex items-center gap-1.5 border-l border-line pl-4">
              <span className="size-2 rounded-full transition-colors duration-500" style={{ background: tone }} />
              {label(segment.mood)}
            </span>
          )}
        </div>

        <div className="col-span-2 flex items-center justify-center gap-1 sm:col-span-1">
          <button className={icon} disabled={!hasPrevious} onClick={onPrevious} aria-label="Previous chapter"><ChevronLeft size={20} /></button>
          <button className={`${icon} relative`} disabled={off} onClick={() => engine?.skip(-15)} aria-label="Back 15 seconds">
            <RotateCcw size={25} strokeWidth={1.5} /><span className="absolute text-[8px] font-bold">15</span>
          </button>
          <button
            disabled={off}
            onClick={() => engine?.toggle()}
            aria-label={playing || state.status === "loading" ? "Pause" : "Play"}
            className="mx-1 grid size-11 place-items-center rounded-full bg-paper text-ink transition-transform hover:scale-105 active:scale-95 disabled:opacity-40"
          >
            {state.status === "loading" ? <LoaderCircle size={20} className="animate-spin" /> : playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" className="translate-x-px" />}
          </button>
          <button className={`${icon} relative`} disabled={off} onClick={() => engine?.skip(15)} aria-label="Forward 15 seconds">
            <RotateCw size={25} strokeWidth={1.5} /><span className="absolute text-[8px] font-bold">15</span>
          </button>
          <button className={icon} disabled={!hasNext} onClick={onNext} aria-label="Next chapter"><ChevronRight size={20} /></button>
        </div>

        <div className="col-span-2 flex items-center justify-center gap-4 text-sm sm:col-span-1 sm:justify-end">
          <label className="text-soft hover:text-paper">
            <span className="sr-only">Speed</span>
            <select value={state.speed} disabled={off} onChange={(e) => engine?.setSpeed(Number(e.target.value))} className="min-h-11 min-w-11 bg-transparent py-2 tabular-nums *:bg-raised">
              {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
          <VoiceMenu voices={voices} current={state.provider} cast={cast} fixed={fixed} castHref={castHref} disabled={off} onVoices={onVoices} onCast={onCast} />
          <Ambient hushed={handheld && state.provider === "browser"} sound={sound} onSound={onSound} dim={dim} score={score} playing={playing || (heard && state.status === "loading")} />
        </div>
      </div>
    </section>
  );
}
