"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Plus, Volume2 } from "lucide-react";
import { api } from "@/lib/api";
import { sayWord } from "@/lib/player/say";
import type { Definition, Meaning } from "@/lib/words";

export function Meanings({ meanings }: { meanings: Meaning[] }) {
  return (
    <ol className="space-y-2 text-sm leading-relaxed">
      {meanings.map((m, i) => (
        <li key={i}>
          {m.part && <span className="mr-2 text-soft">{m.part}</span>}{m.text}
          {m.example && <span className="block font-read text-soft">“{m.example}”</span>}
        </li>
      ))}
    </ol>
  );
}

export function HearWord({ word, onHear }: { word: string; onHear?: () => void }) {
  const [mute, setMute] = useState(false);
  return (
    <button onClick={() => { onHear?.(); setMute(!sayWord(word)); }} aria-label={`Hear “${word}”`} className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper">
      <Volume2 size={17} /><span className="ul">{mute ? "This browser cannot speak" : "Hear it"}</span>
    </button>
  );
}

/** What a word means, with a button to hear it and one to keep it. */
export function WordPanel({ word, chapterId, line, onHear }: { word: string; chapterId: string; line: number; onHear?: () => void }) {
  const [found, setFound] = useState<(Definition & { savedId: string | null }) | null>(null);
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const load = useCallback(() => {
    let live = true;
    setFound(null);
    setError(null);
    setProblem("");
    api<Definition & { savedId: string | null }>(`/api/dictionary?word=${encodeURIComponent(word)}`, "GET").then(
      (r) => live && setFound(r),
      (e: Error & { code?: string }) => live && setError({ text: e.message, retry: e.code !== "unknown" }),
    );
    return () => { live = false; };
  }, [word]);
  useEffect(() => load(), [load]);

  async function keep() {
    if (!found) return;
    setBusy(true);
    setProblem("");
    try {
      if (found.savedId) await api("/api/words", "DELETE", { id: found.savedId });
      const savedId = found.savedId ? null : (await api<{ id: string }>("/api/words", "POST", { word: found.word, chapterId, line })).id;
      setFound((f) => f && { ...f, savedId });
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <section aria-label={`Meaning of ${word}`} aria-busy={!found && !error} className="mt-3 rounded-xl bg-raised p-4">
      <h3 className="font-display text-lg font-semibold">{found?.word ?? word}</h3>
      <div aria-live="polite" className="mt-2">
        {found ? <div className="max-h-44 overflow-y-auto" tabIndex={0}><Meanings meanings={found.meanings} /></div>
          : error ? <p className="text-sm text-soft">{error.text} {error.retry && <button onClick={load} className="ul tap ml-2 text-paper">Try again</button>}</p>
          : <div><span className="sr-only">Looking it up…</span><div className="h-3 w-11/12 animate-pulse rounded bg-line" /><div className="mt-3 h-3 w-2/3 animate-pulse rounded bg-line" /></div>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-6">
        <HearWord word={found?.word ?? word} onHear={onHear} />
        {found && (
          <button disabled={busy} aria-pressed={Boolean(found.savedId)} onClick={keep} className="group inline-flex min-h-11 items-center gap-2 text-sm">
            {found.savedId ? <Check size={17} className="text-butter" /> : <Plus size={17} className="text-soft" />}<span className="ul">{found.savedId ? "On my word list" : "Save to my word list"}</span>
          </button>
        )}
      </div>
      {problem && <p role="alert" className="text-sm text-romantic">{problem}</p>}
      {found && <p className="text-xs text-soft">Meanings from Wiktionary, CC BY-SA.{found.savedId && <> <Link href="/words" className="ul tap ml-1">See the list</Link></>}</p>}
    </section>
  );
}
