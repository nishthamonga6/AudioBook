"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Play, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { FREE_BOOKS, LICENCE, minutesOf, sourceOf, type FreeBook } from "@/lib/discover";
import { unlockSpeaker } from "@/lib/player/speaker";
import { MOODS, type Mood } from "@/lib/types";
import { Cover } from "./Cover";
import { label, MOOD_COLOR } from "./mood";

/** "Neutral" means little to somebody picking a book. */
export const moodName = (m: Mood) => (m === "neutral" ? "Calm" : label(m));
export const hours = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 30) / 2} h`);

/** The free books, by mood. */
export function Discover({ mine: initial, fresh }: { mine: Record<string, string>; fresh: boolean }) {
  const router = useRouter();
  const [mine, setMine] = useState(initial);
  const [mood, setMood] = useState<Mood | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const moods = MOODS.filter((m) => FREE_BOOKS.some((b) => b.mood === m));

  async function add(book: FreeBook, listen: boolean) {
    if (listen) unlockSpeaker(); // a phone only allows sound that begins with a tap
    setBusy(book.id);
    setError(null);
    try {
      const id = mine[book.id] ?? (await api<{ id: string }>("/api/discover", "POST", { id: book.id })).id;
      setMine((m) => ({ ...m, [book.id]: id }));
      if (listen) return router.push(`/library/${id}?play=1`); // stays busy until the book is open
    } catch (e) {
      setError({ id: book.id, text: (e as Error).message });
    }
    setBusy(null);
  }

  return (
    <main className="mx-auto max-w-6xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
      <h1 className="font-display text-2xl font-semibold tracking-tight">{fresh ? "Pick one and start listening" : "Discover"}</h1>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">Twelve classics that are free for everyone. One tap adds a book to your library.</p>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-6 text-sm">
        <button aria-pressed={!mood} onClick={() => setMood(null)} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">All</button>
        {moods.map((m) => (
          <button key={m} aria-pressed={mood === m} onClick={() => setMood(m)} className="tap inline-flex items-center gap-2 text-soft hover:text-paper aria-pressed:text-paper">
            <span className="size-2 rounded-full" style={{ background: MOOD_COLOR[m] }} /><span className="ul" aria-pressed={mood === m}>{moodName(m)}</span>
          </button>
        ))}
      </div>
      {moods.filter((m) => !mood || m === mood).map((m) => (
        <section key={m} aria-labelledby={`mood-${m}`} className="mt-10">
          <h2 id={`mood-${m}`} className="flex items-center gap-2.5 font-display text-lg font-semibold"><span className="size-2.5 rounded-full" style={{ background: MOOD_COLOR[m] }} />{moodName(m)}</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
            {FREE_BOOKS.filter((b) => b.mood === m).map((b) => (
              <li key={b.id} className="grid animate-rise grid-cols-[6rem_1fr] gap-5">
                <Cover title={b.title} className="self-start shadow-lg shadow-black/40" />
                <div className="min-w-0">
                  <h3 className="font-display font-semibold leading-tight">{b.title}</h3>
                  <p className="mt-1 text-xs text-soft">{b.author}, {b.year} · about {hours(minutesOf(b.id))}</p>
                  <p className="mt-2 text-sm leading-relaxed">{b.about}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <button disabled={busy !== null} onClick={() => add(b, true)} className="cta" aria-label={`Listen to ${b.title}`}><Play size={14} fill="currentColor" /> {busy === b.id ? "Opening…" : "Listen"}</button>
                    {mine[b.id] ? (
                      <Link href={`/library/${mine[b.id]}`} className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper"><Check size={15} className="text-butter" /><span className="ul">In your library</span></Link>
                    ) : (
                      <button disabled={busy !== null} onClick={() => add(b, false)} className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper" aria-label={`Add ${b.title} to your library`}><Plus size={15} /><span className="ul">Add</span></button>
                    )}
                  </div>
                  {error?.id === b.id && <p role="alert" className="mt-2 text-sm text-romantic">{error.text}</p>}
                  <p className="mt-2 text-xs text-soft">{LICENCE} · <a href={sourceOf(b)} target="_blank" rel="noreferrer" className="ul tap">Project Gutenberg no. {b.gutenberg}</a></p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
