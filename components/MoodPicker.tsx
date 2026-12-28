"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Play, Shuffle } from "lucide-react";
import { pickBook, TIMES, type Candidate, type Time } from "@/lib/pick";
import { MOODS, type Mood } from "@/lib/types";
import { Cover } from "./Cover";
import { moodName } from "./Discover";
import { MOOD_COLOR } from "./mood";
import { useStartBook } from "./NextBook";

/** Two taps and one book: how do you feel, and how long have you got? */
export function MoodPicker({ books }: { books: Candidate[] }) {
  const [mood, setMood] = useState<Mood | null>(null);
  const [time, setTime] = useState<Time | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const { start, busy, error } = useStartBook();
  const pick = useMemo(() => (mood && time ? pickBook(books, mood, time, skip) : null), [books, mood, time, skip]);
  const another = useMemo(() => (pick && mood && time ? pickBook(books, mood, time, [...skip, pick.book.key]) : null), [pick, books, mood, time, skip]);
  const choice = "min-h-14 rounded-2xl px-5 py-3 text-left font-display font-semibold transition-[background-color,box-shadow,translate] hover:-translate-y-0.5";
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Pick for me</h1>
      <h2 id="pick-mood" className="mt-6 text-sm text-soft">What are you in the mood for?</h2>
      <div role="group" aria-labelledby="pick-mood" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {MOODS.map((m) => (
          <button key={m} aria-pressed={mood === m} onClick={() => { setMood(m); setSkip([]); }} className={`${choice} bg-panel aria-pressed:text-ink`} style={mood === m ? { background: MOOD_COLOR[m] } : { boxShadow: `inset 0 -3px ${MOOD_COLOR[m]}` }}>{moodName(m)}</button>
        ))}
      </div>
      <h2 id="pick-time" className="mt-8 text-sm text-soft">How long have you got?</h2>
      <div role="group" aria-labelledby="pick-time" className="mt-3 grid grid-cols-3 gap-3">
        {TIMES.map((t) => (
          <button key={t} aria-pressed={time === t} onClick={() => { setTime(t); setSkip([]); }} className={`${choice} bg-panel aria-pressed:bg-paper aria-pressed:text-ink`}>{t} min</button>
        ))}
      </div>
      <div aria-live="polite" className="mt-10">
        {!mood || !time ? (
          <p className="text-sm text-soft">{mood ? "Now pick a time." : time ? "Now pick a mood." : "Pick a mood and a time, and one book comes up."}</p>
        ) : !pick ? (
          <div className="rounded-2xl bg-panel p-6">
            <p className="font-display text-lg font-semibold">{skip.length ? "That was everything for this mood" : `Nothing ${moodName(mood).toLowerCase()} is left to hear`}</p>
            <p className="mt-2 text-sm text-soft">Try another mood, or add a book of your own.</p>
            <div className="mt-5 flex flex-wrap items-center gap-6 text-sm">
              {skip.length > 0 && <button onClick={() => setSkip([])} className="cta">Start over</button>}
              <Link href="/upload" className="ul tap">Upload a book</Link>
            </div>
          </div>
        ) : (
          <section key={pick.book.key} aria-label="Suggested book" className="grid animate-rise grid-cols-[6rem_1fr] items-center gap-5 rounded-2xl bg-panel p-5 sm:grid-cols-[9rem_1fr] sm:gap-8 sm:p-6">
            <Cover title={pick.book.title} className="shadow-xl shadow-black/40" />
            <div className="min-w-0">
              <p className="text-sm text-soft">{pick.book.from === "discover" ? "Free on Discover" : pick.book.started ? "You are in the middle of this one" : "Waiting in your library"}</p>
              <h2 className="mt-1 font-display text-xl font-semibold leading-tight">{pick.book.title}</h2>
              {pick.book.author && <p className="mt-1 text-xs text-soft">{pick.book.author}</p>}
              <p className="mt-2 text-sm">
                {pick.first === pick.last ? `Chapter ${pick.first}` : `Chapters ${pick.first} to ${pick.last}`}, about {pick.minutes} min.
                {pick.partly && ` That is longer than ${time} minutes, but your place is kept.`}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <button disabled={busy} onClick={() => start(pick.book.bookId ? { bookId: pick.book.bookId } : { freeId: pick.book.freeId! }, pick.first)} className="cta"><Play size={14} fill="currentColor" /> {busy ? "Opening…" : "Listen"}</button>
                {another && <button disabled={busy} onClick={() => setSkip((s) => [...s, pick.book.key])} className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper"><Shuffle size={15} /><span className="ul">Something else</span></button>}
              </div>
              {error && <p role="alert" className="mt-3 text-sm text-romantic">{error}</p>}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
