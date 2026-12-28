"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Play, Search, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { unlockSpeaker } from "@/lib/player/speaker";
import type { SavedWord } from "@/lib/words";
import { HearWord, Meanings } from "./WordPanel";

/** The words somebody saved while reading. */
export function Words() {
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    setError("");
    api<{ words: SavedWord[] }>("/api/words", "GET").then((r) => setWords(r.words), (e: Error) => setError(`Your words did not load. ${e.message}`));
  }, []);
  useEffect(load, [load]);
  async function remove(id: string) {
    setBusy(id);
    setError("");
    try {
      await api("/api/words", "DELETE", { id });
      setWords((list) => list!.filter((w) => w.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  }
  const shown = words?.filter((w) => w.word.includes(query.trim().toLowerCase()));
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
      <h1 className="font-display text-2xl font-semibold tracking-tight">My words</h1>
      {error && <p role="alert" className="mt-4 text-sm text-romantic">{error} {!words && <button onClick={load} className="ul tap ml-2 text-paper">Try again</button>}</p>}
      {!words && !error && <div role="status" aria-label="Loading your words" className="mt-8 space-y-5">{[92, 70, 85].map((w) => <div key={w} className="h-14 animate-pulse rounded-lg bg-panel" style={{ width: `${w}%` }} />)}</div>}
      {words && !words.length && (
        <div className="mt-8 animate-rise rounded-2xl bg-panel p-6">
          <h2 className="font-display text-lg font-semibold">No words yet</h2>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">Tap a word while you read to see what it means. Save it there and it waits for you here.</p>
          <Link href="/library" className="cta mt-5">Open a book</Link>
        </div>
      )}
      {words && words.length > 0 && (
        <label className="relative mt-4 block sm:max-w-64">
          <span className="sr-only">Search your words</span>
          <Search size={15} className="absolute left-0 top-1/2 -translate-y-1/2 text-soft" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${words.length} ${words.length === 1 ? "word" : "words"}`} className="field min-h-11 pl-6 text-sm" />
        </label>
      )}
      {shown && words!.length > 0 && !shown.length && <p className="mt-10 text-soft">That word is not on your list.</p>}
      <ul className="mt-4 divide-y divide-line">
        {shown?.map((w) => (
          <li key={w.id} className="py-5">
            <div className="flex items-center gap-4">
              <h2 className="min-w-0 flex-1 font-display text-lg font-semibold [overflow-wrap:anywhere]">{w.word}</h2>
              <HearWord word={w.word} />
              <button disabled={busy === w.id} onClick={() => remove(w.id)} aria-label={`Remove ${w.word}`} className="-mr-3 grid size-11 shrink-0 place-items-center text-soft hover:text-romantic disabled:opacity-40"><Trash2 size={15} /></button>
            </div>
            <Meanings meanings={w.meanings} />
            {w.from && (
              <Link href={`/library/${w.from.bookId}?chapter=${w.from.chapterNumber}&line=${w.from.line}&play=1`} prefetch={false} onClick={unlockSpeaker} className="group mt-3 flex min-h-11 gap-3 text-soft hover:text-paper">
                <Play size={13} fill="currentColor" className="mt-1.5 shrink-0 text-butter" />
                <span className="min-w-0"><span className="line-clamp-3 font-read text-base leading-snug">{w.from.quote}</span><span className="mt-1 block truncate text-xs">{w.from.title}</span></span>
              </Link>
            )}
          </li>
        ))}
      </ul>
      {words && words.length > 0 && <p className="mt-8 text-xs text-soft">Meanings from Wiktionary, CC BY-SA.</p>}
    </main>
  );
}
