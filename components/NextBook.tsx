"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Play } from "lucide-react";
import { api } from "@/lib/api";
import { unlockSpeaker } from "@/lib/player/speaker";
import type { NextPart } from "@/lib/series";
import { Cover } from "./Cover";

/** Opens a book and starts it. A free one is put in the library first. */
export function useStartBook() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start(book: { bookId: string } | { freeId: string }, chapter?: number) {
    unlockSpeaker(); // a phone only allows sound that begins with a tap
    setBusy(true);
    setError("");
    try {
      const id = "bookId" in book ? book.bookId : (await api<{ id: string }>("/api/discover", "POST", { id: book.freeId })).id;
      router.push(`/library/${id}?${chapter ? `chapter=${chapter}&` : ""}play=1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return { start, busy, error };
}

/** At the end of a book: the next part of its series. */
export function NextBook({ next, ended }: { next: NextPart; ended: boolean }) {
  const { start, busy, error } = useStartBook();
  return (
    <section aria-label="Next in this series" className="mt-12 grid animate-rise grid-cols-[5rem_1fr] items-center gap-5 rounded-2xl bg-panel p-5">
      <Cover title={next.title} className="shadow-lg shadow-black/40" />
      <div className="min-w-0">
        <p className="text-sm text-soft">{ended ? "That was the end. Next" : "Next"} in {next.series.name}, book {next.series.number}</p>
        <h2 className="mt-1 font-display text-lg font-semibold leading-tight">{next.title}</h2>
        <button disabled={busy} onClick={() => start(next)} className="cta mt-4"><Play size={14} fill="currentColor" /> {busy ? "Opening…" : "bookId" in next ? "Listen" : "Add and listen"}</button>
        {error && <p role="alert" className="mt-3 text-sm text-romantic">{error}</p>}
      </div>
    </section>
  );
}
