"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import { madeWith, type Cast } from "@/lib/player/direction";
import { maker, type MakerState } from "@/lib/player/maker";
import { studioReady } from "@/lib/player/studio";
import type { ChapterMeta } from "@/lib/types";

interface Props {
  chapter: ChapterMeta;
  chapters: ChapterMeta[];
  /** This device has the expressive voices, so it can make recordings. */
  canMake: boolean;
  /** A phone or tablet, which plays recordings instead. */
  handheld: boolean;
  cast: Cast;
  /** Who is logged in: the other devices must use the same account. */
  account?: string;
  /** With the voices it was made with, or null when the recording is gone. */
  onChange: (id: string, made: string | null) => void;
}
const empty: MakerState = { queue: [], progress: 0, done: [], error: "", held: false };
const AHEAD = 5;
/** Recorded with the voices the book has now. */
export const isCurrent = (c: ChapterMeta, cast: Cast) => c.recorded && c.made === madeWith(cast, c.speakers);

/** Makes a chapter once on the computer, so that it sounds the same on every device. */
export function Recording({ chapter, chapters, canMake, handheld, cast, account, onChange }: Props) {
  const work = useSyncExternalStore(maker.subscribe, maker.get, () => empty);
  const [error, setError] = useState("");
  const last = work.done.at(-1);
  useEffect(() => {
    if (last) onChange(last.id, last.made);
  }, [last, onChange]);

  const good = isCurrent(chapter, cast);
  // The chapter on screen and the next few make themselves, so the phone has them without anybody asking.
  const auto = canMake && !handheld;
  useEffect(() => {
    if (!auto) return;
    const at = chapters.findIndex((c) => c.id === chapter.id);
    const next = chapters.slice(at).filter((c, i) => (i === 0 || !c.isCompleted) && !c.audioOff && !isCurrent(c, cast)).slice(0, AHEAD);
    // Never starts the big download of the voices by itself.
    const timer = setInterval(() => {
      if (!studioReady()) return;
      clearInterval(timer);
      maker.auto(next, cast);
    }, 4000);
    return () => clearInterval(timer);
  }, [auto, chapter.id, chapters, cast]);

  if (!auto) return null;
  const missing = chapters.filter((c) => !isCurrent(c, cast));
  const at = work.queue.findIndex((job) => job.id === chapter.id);
  const making = chapters.find((c) => c.id === work.queue[0]?.id);
  const link = "ul tap text-soft hover:text-paper";
  async function remove() {
    setError("");
    await api(`/api/chapters/${chapter.id}/audio`, "DELETE").then(() => onChange(chapter.id, null), (e: Error) => setError(e.message));
  }
  return (
    <section aria-label="Recording for other devices" className="mb-8 rounded-xl bg-panel p-4 text-sm">
      <p className="flex items-center gap-2.5">
        <Smartphone size={16} className={good ? "text-butter" : "text-soft"} />
        {good ? "Recorded. It sounds the same on your phone and tablet." : chapter.recorded ? "Outdated: this recording has the voices from before your change." : "This chapter is not on your phone and tablet yet."}
      </p>
      {account && <p className="mt-2 leading-relaxed text-soft [overflow-wrap:anywhere]">On your phone, log in with the same account: <span className="text-paper">{account}</span></p>}
      {work.queue.length > 0 && (
        <div role="status" className="mt-3">
          <div className="h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full origin-left rounded-full bg-butter transition-transform" style={{ transform: `scaleX(${work.progress})` }} />
          </div>
          <p className="mt-2 text-soft">
            Recording {making?.title ?? "another book"}: {Math.round(work.progress * 100)}%{work.queue.length > 1 && `, ${work.queue.length - 1} more after it`}. {work.held ? "Waits while you listen." : "Keep VoxBook open."}
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-6">
        {!good && at < 0 && <button className={link} onClick={() => maker.add([chapter], cast)}>Record for all devices</button>}
        {missing.length > 1 && missing.some((c) => !work.queue.some((job) => job.id === c.id)) && (
          <button className={link} onClick={() => maker.add(missing, cast)}>Record all {missing.length} chapters</button>
        )}
        {work.queue.length > 0 && <button className={link} onClick={() => maker.stop()}>Stop</button>}
        {good && at < 0 && <button className={link} onClick={() => maker.add([chapter], cast)}>Record again</button>}
        {chapter.recorded && at < 0 && <button className={link} onClick={remove}>Remove recording</button>}
        <Link className={link} href="/saved#synced">Storage</Link>
      </div>
      {(error || work.error) && <p role="alert" className="mt-2 text-romantic">{error || work.error}</p>}
    </section>
  );
}
