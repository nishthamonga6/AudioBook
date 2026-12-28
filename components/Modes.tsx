"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Car, Clapperboard, History, LoaderCircle, Moon, Music, Pause, Play, RotateCcw, RotateCw, VolumeOff, X } from "lucide-react";
import { BED_TIMES, FADE_MS } from "@/lib/player/bedtime";
import type { NarrationEngine, PlayerState } from "@/lib/player/engine";
import type { Segment } from "@/lib/types";
import type { Bedtime } from "./useBedtime";

export type Mode = "cinema" | "drive" | "bedtime";
const MODES: [Mode, string, typeof Car][] = [["cinema", "Cinema", Clapperboard], ["drive", "Drive", Car], ["bedtime", "Bedtime", Moon]];
const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export function ModeButtons({ onOpen, bedtime, onSmart, children }: { onOpen: (m: Mode) => void; bedtime: Bedtime; onSmart?: () => void; children?: ReactNode }) {
  return (
    <div role="group" aria-label="Listening modes and recap" className="mb-8 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {MODES.map(([mode, name, Icon]) => (
        <button key={mode} onClick={() => onOpen(mode)} className={`group inline-flex min-h-11 items-center gap-2 ${mode === "bedtime" && bedtime.left !== null ? "text-butter" : "text-soft hover:text-paper"}`}>
          <Icon size={16} /><span className="ul">{name}{mode === "bedtime" && bedtime.left !== null ? `, ${minutes(bedtime.left)} min left` : ""}</span>
        </button>
      ))}
      {onSmart && <button onClick={onSmart} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper"><History size={16} /><span className="ul">Story so far</span></button>}
      {children}
    </div>
  );
}

/** Keeps the screen on, where the device lets a page do that. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const ask = () => {
      if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((l) => (live ? (lock = l) : void l.release()), () => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask); // it is lost whenever the page is hidden
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}

interface Props {
  mode: Mode;
  onClose: () => void;
  engine: NarrationEngine | null;
  state: PlayerState;
  book: string;
  chapter: string;
  segment: Segment | undefined;
  /** Colour of the scene. */
  tone: string;
  speaker: { name: string; color: string } | null;
  sound: boolean;
  onSound: (on: boolean) => void;
  bedtime: Bedtime;
}

/** Everything else out of the way. The player goes on underneath, so nothing stops when a mode opens or closes. */
export function ModeScreen(props: Props) {
  const { mode, onClose, engine, state } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useAwake(mode !== "bedtime");
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLElement>("[data-first]")?.focus();
    // Phones without this still fill the whole page.
    const root = document.documentElement;
    if (mode !== "bedtime" && !document.fullscreenElement) void root.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [mode]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") engine?.skip(-15);
    else if (e.key === "ArrowRight") engine?.skip(15);
    else if (e.key === " " && !(e.target as HTMLElement).closest("button")) engine?.toggle();
    else return;
    e.preventDefault();
  };
  const Screen = { cinema: Cinema, drive: Drive, bedtime: Sleep }[mode];
  return (
    <dialog
      ref={dialog}
      aria-label={`${MODES.find(([m]) => m === mode)![1]} mode`}
      onKeyDown={onKey}
      onClose={() => close.current()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden bg-ink text-paper open:flex backdrop:bg-ink"
    >
      <div className="min-h-0 flex-1"><Screen {...props} /></div>
      {state.notice && <p role="status" className="shrink-0 bg-panel px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 text-center text-sm">{state.notice}</p>}
    </dialog>
  );
}

const frame = "flex h-full flex-col px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]";
function Top({ children, onClose }: { children?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1 pt-2.5">{children}</div>
      <button onClick={onClose} aria-label="Leave this mode" className="grid size-14 shrink-0 place-items-center rounded-full text-soft hover:text-paper"><X size={26} /></button>
    </div>
  );
}
const busy = (s: PlayerState) => s.status === "playing" || s.status === "loading";
function PlayIcon({ state, size }: { state: PlayerState; size: number }) {
  if (state.status === "loading") return <LoaderCircle size={size} className="animate-spin" />;
  return state.status === "playing" ? <Pause size={size} fill="currentColor" /> : <Play size={size} fill="currentColor" className="translate-x-[4%]" />;
}
function Skip({ by, engine, size, className }: { by: 15 | -15; engine: NarrationEngine | null; size: number; className: string }) {
  const Icon = by < 0 ? RotateCcw : RotateCw;
  return (
    <button disabled={!engine} onClick={() => engine?.skip(by)} aria-label={by < 0 ? "Back 15 seconds" : "Skip 15 seconds"} className={`relative grid place-items-center disabled:opacity-40 ${className}`}>
      <Icon size={size} strokeWidth={1.4} /><span className="absolute font-bold" style={{ fontSize: size * 0.3 }}>15</span>
    </button>
  );
}

function Cinema({ onClose, engine, state, book, chapter, segment, tone, speaker, sound, onSound }: Props) {
  const text = segment?.text ?? "";
  const size = text.length > 260 ? "text-xl sm:text-3xl" : text.length > 120 ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl";
  return (
    <div className="h-full" style={{ "--tone": tone, background: "radial-gradient(120% 80% at 50% 110%, color-mix(in srgb, var(--tone) 38%, transparent), transparent 70%), radial-gradient(90% 60% at 50% -10%, color-mix(in srgb, var(--tone) 16%, transparent), transparent 70%)" } as CSSProperties}>
      <div className={frame}>
        <Top onClose={onClose}><p className="truncate text-sm text-soft">{book} · {chapter}</p></Top>
        <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto py-6">
          <div className="mx-auto max-w-4xl text-center">
            <p className="mb-4 min-h-7 font-display text-lg font-semibold" style={{ color: speaker?.color }}>{speaker?.name}</p>
            {segment ? <p key={`${chapter}${state.index}`} data-cinema className={`animate-rise text-balance font-read leading-snug ${size}`}>{text}</p> : <p role="status" className="text-soft">Opening the next chapter…</p>}
          </div>
        </div>
        <div className="flex items-center justify-center gap-4 sm:gap-7">
          <Skip by={-15} engine={engine} size={34} className="size-14 rounded-full hover:text-butter" />
          <button data-first disabled={!engine} onClick={() => engine?.toggle()} aria-label={busy(state) ? "Pause" : "Play"} className="grid size-16 place-items-center rounded-full bg-paper text-ink transition-transform hover:scale-105 disabled:opacity-40"><PlayIcon state={state} size={26} /></button>
          <Skip by={15} engine={engine} size={34} className="size-14 rounded-full hover:text-butter" />
        </div>
        <button aria-pressed={sound} onClick={() => onSound(!sound)} className="group mx-auto mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper aria-pressed:text-paper">
          {sound ? <Music size={16} /> : <VolumeOff size={16} />}<span className="ul">Background sound {sound ? "on" : "off"}</span>
        </button>
      </div>
    </div>
  );
}

function Drive({ onClose, engine, state, book, chapter }: Props) {
  const big = "rounded-[2rem] transition-colors active:bg-butter active:text-ink";
  return (
    <div className={frame}>
      <Top onClose={onClose}>
        <p className="truncate font-display text-xl font-semibold">{book}</p>
        <p className="truncate text-base text-soft">{chapter}</p>
      </Top>
      {/* Side by side when the phone lies in its holder, play on top when it stands. */}
      <div className="mt-4 grid min-h-0 flex-1 grid-cols-2 grid-rows-[3fr_2fr] gap-4 landscape:grid-cols-[1fr_1.6fr_1fr] landscape:grid-rows-1">
        <button data-first disabled={!engine} onClick={() => engine?.toggle()} aria-label={busy(state) ? "Pause" : "Play"} className={`${big} col-span-2 grid place-items-center bg-paper text-ink disabled:opacity-50 landscape:order-2 landscape:col-span-1`}><PlayIcon state={state} size={130} /></button>
        <Skip by={-15} engine={engine} size={96} className={`${big} bg-panel landscape:order-1`} />
        <Skip by={15} engine={engine} size={96} className={`${big} bg-panel landscape:order-3`} />
      </div>
    </div>
  );
}

function Sleep({ onClose, engine, state, chapter, bedtime }: Props) {
  const { left } = bedtime;
  const start = (m: number) => {
    bedtime.set(m);
    if (engine && !busy(state)) engine.play(); // still inside the tap
  };
  return (
    <div className={frame}>
      <Top onClose={onClose}><p className="truncate text-sm text-soft">{chapter}</p></Top>
      <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto py-6">
        <div className="w-full max-w-sm text-center">
          <Moon size={36} className="mx-auto text-butter" />
          {left === null ? (
            <>
              <h2 className="mt-5 font-display text-2xl font-semibold">Stop reading after</h2>
              <div className="mt-6 grid grid-cols-2 gap-3">
                {BED_TIMES.map((m, i) => <button key={m} data-first={i === 0 || undefined} disabled={!engine} onClick={() => start(m)} className="min-h-16 rounded-2xl bg-panel font-display text-lg font-semibold hover:bg-raised disabled:opacity-40">{m} min</button>)}
              </div>
              <p className="mt-6 text-sm leading-relaxed text-soft">Over the last 5 minutes the voice gets quieter and slower, then it stops. Next time you can go back to where that began.</p>
            </>
          ) : (
            <>
              <h2 role="timer" className="mt-5 font-display text-3xl font-semibold tabular-nums">{minutes(left)} min left</h2>
              <p className="mt-2 text-sm text-soft">{left <= FADE_MS ? "Getting quieter and slower. Sleep well." : busy(state) ? "You can lock the screen now." : "The time waits while the book is paused."}</p>
              <button data-first disabled={!engine} onClick={() => engine?.toggle()} aria-label={busy(state) ? "Pause" : "Play"} className="mx-auto mt-8 grid size-16 place-items-center rounded-full bg-raised disabled:opacity-40"><PlayIcon state={state} size={26} /></button>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-sm">
                <button onClick={() => bedtime.set(15)} className="ul tap min-h-11">{left > 15 * 60_000 ? "Only 15 minutes" : "15 more minutes"}</button>
                <button onClick={bedtime.off} className="ul tap min-h-11 text-soft hover:text-paper">Turn off the timer</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
