"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import type { Cast } from "@/lib/player/direction";
import { maker } from "@/lib/player/maker";
import type { ChapterMeta } from "@/lib/types";

interface Props {
  chapter: ChapterMeta;
  chapters: ChapterMeta[];
  /** This device has the expressive voices, so it can make recordings. */
  canMake: boolean;
  /** A phone or tablet, which plays recordings instead. */
  handheld: boolean;
  cast: Cast;
  onChange: (id: string, recorded: boolean) => void;
}
const empty = { queue: [], progress: 0, done: [], error: "" };

/** Makes a chapter once on the computer, so that it sounds the same on every device. */
export function Recording({ chapter, chapters, canMake, handheld, cast, onChange }: Props) {
  const work = useSyncExternalStore(maker.subscribe, maker.get, () => empty);
  const [error, setError] = useState("");
  const last = work.done.at(-1);
  useEffect(() => {
    if (last) onChange(last, true);
  }, [last, onChange]);

  if (handheld || !canMake) {
    return chapter.recorded || !handheld ? null : (
      <p className="mb-8 rounded-xl bg-panel p-4 text-sm leading-relaxed text-soft">
        This chapter is not recorded yet, so this device reads it with its own basic voice. To hear the same voices as on your computer, open the book there and press <span className="text-paper">Record for all devices</span>.
      </p>
    );
  }
  const missing = chapters.filter((c) => !c.recorded);
  const at = work.queue.indexOf(chapter.id);
  const making = chapters.find((c) => c.id === work.queue[0]);
  const link = "ul tap text-soft hover:text-paper";
  async function remove() {
    setError("");
    await api(`/api/chapters/${chapter.id}/audio`, "DELETE").then(() => onChange(chapter.id, false), (e: Error) => setError(e.message));
  }
  return (
    <section aria-label="Recording for other devices" className="mb-8 rounded-xl bg-panel p-4 text-sm">
      <p className="flex items-center gap-2.5">
        <Smartphone size={16} className={chapter.recorded ? "text-butter" : "text-soft"} />
        {chapter.recorded ? "Recorded. It sounds the same on your phone and tablet." : "Hear these exact voices on your phone and tablet."}
      </p>
      {work.queue.length > 0 && (
        <div role="status" className="mt-3">
          <div className="h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full origin-left rounded-full bg-butter transition-transform" style={{ transform: `scaleX(${work.progress})` }} />
          </div>
          <p className="mt-2 text-soft">
            Recording {making?.title ?? "another book"}: {Math.round(work.progress * 100)}%{work.queue.length > 1 && `, ${work.queue.length - 1} more after it`}. Keep VoxBook open.
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-6">
        {!chapter.recorded && at < 0 && <button className={link} onClick={() => maker.add([chapter.id], cast)}>Record for all devices</button>}
        {missing.length > 1 && missing.some((c) => !work.queue.includes(c.id)) && (
          <button className={link} onClick={() => maker.add(missing.map((c) => c.id), cast)}>Record all {missing.length} chapters</button>
        )}
        {work.queue.length > 0 && <button className={link} onClick={() => maker.stop()}>Stop</button>}
        {chapter.recorded && at < 0 && <button className={link} onClick={() => maker.add([chapter.id], cast)}>Record again</button>}
        {chapter.recorded && at < 0 && <button className={link} onClick={remove}>Remove recording</button>}
      </div>
      {(error || work.error) && <p role="alert" className="mt-2 text-romantic">{error || work.error}</p>}
    </section>
  );
}
