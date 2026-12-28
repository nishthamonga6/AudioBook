"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { CircleCheck, Download } from "lucide-react";
import { removeSaved, savedChapters, saveChapter, type SavedChapter } from "@/lib/player/offline";
import type { ChapterAudio } from "@/lib/types";

export const megabytes = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

interface Props {
  from: Pick<SavedChapter, "userId" | "bookId" | "bookTitle" | "meta">;
  audio: ChapterAudio | null;
}

/** Keeps a recorded chapter on this device. Other voices are made while they speak, so there is no file to keep. */
export function SaveOffline({ from, audio }: Props) {
  const list = useSyncExternalStore(savedChapters.subscribe, savedChapters.get, () => null);
  const [part, setPart] = useState<number | null>(null);
  const [error, setError] = useState("");
  if (!list || typeof indexedDB === "undefined") return null;
  const saved = list.find((c) => c.id === from.meta.id);
  const old = saved && audio && saved.data.audio?.make !== audio.make;
  const act = async (work: () => Promise<void>) => {
    setError("");
    await work().catch((e: Error) => setError(e.message));
    setPart(null);
  };
  const save = () => act(async () => { setPart(0); await saveChapter(from, setPart); });
  const link = "ul tap text-soft hover:text-paper";
  return (
    <section aria-label="Save offline" className="mb-8 rounded-xl bg-panel p-4 text-sm">
      {part !== null ? (
        <div role="status">
          <div className="h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full origin-left rounded-full bg-butter transition-transform" style={{ transform: `scaleX(${Math.max(0.03, part)})` }} />
          </div>
          <p className="mt-2 text-soft">Saving to this device: {Math.round(part * 100)}%</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          {saved ? (
            <>
              <p className="flex items-center gap-2.5"><CircleCheck size={16} className="text-butter" /> {old ? "An older recording is saved here" : `Saved on this device, ${megabytes(saved.bytes)}`}</p>
              {old && <button onClick={save} className={link}>Save the new one</button>}
              <Link href="/saved" className={link}>See all saved</Link>
              <button onClick={() => act(() => removeSaved((c) => c.id === from.meta.id))} className={link}>Remove</button>
            </>
          ) : (
            <>
              <button onClick={save} className="group inline-flex min-h-7 items-center gap-2.5 tap"><Download size={16} className="text-butter" /><span className="ul">Save offline</span></button>
              <span className="text-soft">Plays without internet{audio && `, ${megabytes(audio.size)}`}</span>
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-romantic">{error}</p>}
    </section>
  );
}
