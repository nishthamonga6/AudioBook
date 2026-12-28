import { useCallback, useEffect, useRef, useState } from "react";
import { AWAKE, FADE_MS, fadeAt, type Asleep, type Dim } from "@/lib/player/bedtime";
import type { NarrationEngine } from "@/lib/player/engine";

interface Options {
  engine: NarrationEngine | null;
  /** The place right now, or null between two chapters. */
  place: () => Asleep | null;
  /** The time is over: stop, and remember where the fading began. */
  onSleep: (asleep: Asleep | null) => void;
}

/** Counts down while the book is read, turns everything down over the last five minutes and then stops it. */
export function useBedtime({ engine, place, onSleep }: Options) {
  const [left, setLeft] = useState<number | null>(null);
  const [dim, setDim] = useState<Dim>(AWAKE);
  const timer = useRef<{ left: number; at: number; running: boolean; mark: Asleep | null } | null>(null);
  const calls = useRef({ place, onSleep });
  calls.current = { place, onSleep };

  const off = useCallback(() => {
    timer.current = null;
    setLeft(null);
    setDim(AWAKE);
  }, []);
  const on = left !== null;
  useEffect(() => {
    if (!on) return;
    const tick = () => {
      const t = timer.current;
      if (!t) return;
      // Real time counts, because a locked phone slows timers down. While paused, nothing counts.
      const now = Date.now();
      if (t.running) t.left -= Math.max(0, now - t.at);
      t.at = now;
      t.running = !engine || engine.state.status === "playing" || engine.state.status === "loading";
      if (t.left <= FADE_MS) t.mark ??= calls.current.place();
      if (t.left > 0) {
        setLeft((shown) => (Math.ceil(t.left / 1000) === Math.ceil((shown ?? 0) / 1000) ? shown : t.left));
        // Small steps nobody hears, about one every two seconds.
        const next = fadeAt(Math.ceil(t.left / 2000) * 2000);
        setDim((d) => (d.volume === next.volume && d.rate === next.rate ? d : next));
        return;
      }
      const { mark } = t;
      timer.current = null;
      calls.current.onSleep(mark);
      off();
    };
    const interval = setInterval(tick, 1000);
    const stop = engine?.subscribe(tick); // sound keeps coming in while the screen is locked
    return () => {
      clearInterval(interval);
      stop?.();
    };
  }, [on, engine, off]);
  useEffect(() => engine?.setDim(dim), [engine, dim]);

  return {
    left,
    dim,
    off,
    /** Starts it, or gives more time. */
    set: useCallback((minutes: number) => {
      timer.current = { left: minutes * 60_000, at: Date.now(), running: false, mark: null };
      setLeft(minutes * 60_000);
      setDim(AWAKE);
    }, []),
  };
}
export type Bedtime = ReturnType<typeof useBedtime>;
