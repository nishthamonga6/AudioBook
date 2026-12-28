"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { maker } from "@/lib/player/maker";
import type { SyncedAudio } from "@/lib/types";
import { megabytes } from "./SaveOffline";

/** The recordings kept in the account, how much room they take, and a way to delete them. */
export function Synced() {
  const [audio, setAudio] = useState<SyncedAudio | null>(null);
  const [doomed, setDoomed] = useState<{ text: string; ids: string[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/audio").catch(() => null);
    if (res?.status === 401) return; // this page also opens without a login
    if (!res?.ok) return setError("Your synced audio could not be loaded.");
    setError("");
    setAudio(await res.json());
  }, []);
  useEffect(() => void load(), [load]);
  const loaded = audio !== null;
  useEffect(() => {
    if (loaded && location.hash === "#synced") document.getElementById("synced")?.scrollIntoView();
  }, [loaded]);

  const ask = (text: string, ids: string[]) => {
    setDoomed({ text, ids });
    setError("");
    dialog.current?.showModal();
  };
  async function remove() {
    if (!doomed) return;
    setBusy(true);
    try {
      await api("/api/audio", "DELETE", { chapters: doomed.ids });
      maker.freed();
      dialog.current?.close();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  if (!audio) return error ? <p role="alert" className="mt-14 text-sm text-romantic">{error} <button onClick={load} className="ul tap ml-2 text-paper">Try again</button></p> : null;

  const all = audio.books.flatMap((b) => b.chapters);
  const outdated = all.filter((c) => c.outdated);
  const size = (list: { bytes: number }[]) => megabytes(list.reduce((n, c) => n + c.bytes, 0));
  const count = (n: number) => (n === 1 ? "1 chapter" : `${n} chapters`);
  const part = Math.min(1, audio.used / audio.limit);
  const link = "ul tap text-soft hover:text-paper";
  return (
    <section id="synced" aria-labelledby="synced-title" className="mt-14 scroll-mt-6 border-t border-line pt-8">
      <h2 id="synced-title" className="font-display text-2xl font-semibold tracking-tight">Synced to your account</h2>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">Chapters recorded on your laptop. They sound the same on every device you log in to, and only you can open them.</p>
      <div role="meter" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} className="mt-5 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-butter" style={{ width: `${part * 100}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-6 text-sm">
        <p>{megabytes(audio.used)} of {Math.round(audio.limit / 1048576)} MB used</p>
        {outdated.length > 0 && <button className={link} onClick={() => ask(`the outdated audio of ${count(outdated.length)}`, outdated.map((c) => c.id))}>Delete outdated, {size(outdated)}</button>}
        {all.length > 1 && <button className={link} onClick={() => ask(`all synced audio, ${count(all.length)}`, all.map((c) => c.id))}>Delete all</button>}
      </div>
      {audio.left < 10 * 1048576 && <p role="status" className="mt-4 rounded-xl bg-panel p-4 text-sm">Almost full, so new chapters may not be recorded. Delete some you have finished.</p>}
      {!all.length && <p className="mt-6 text-sm text-soft">Nothing is synced yet. Open a book on your laptop and leave it open until it says Recorded.</p>}
      <div className="mt-6 divide-y divide-line">
        {audio.books.map((b) => (
          <details key={b.id} className="group/book">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
              <ChevronDown size={16} className="shrink-0 text-soft transition-transform group-open/book:rotate-180" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium">{b.title}</span>
                <span className="mt-0.5 block text-xs text-soft">{count(b.chapters.length)}, {size(b.chapters)}</span>
              </span>
            </summary>
            <ul className="mb-4 pl-7">
              {b.chapters.map((c) => (
                <li key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 py-1.5">
                    {c.title}
                    <span className="mt-0.5 block text-xs text-soft">{megabytes(c.bytes)}{c.outdated && <span className="text-butter">, outdated</span>}</span>
                  </span>
                  <button onClick={() => ask(`the synced audio of ${c.title}`, [c.id])} aria-label={`Delete the synced audio of ${c.title}`} className="-mr-3 grid size-11 shrink-0 place-items-center text-soft transition-colors hover:text-romantic"><Trash2 size={15} /></button>
                </li>
              ))}
              {b.chapters.length > 1 && <li className="pb-2 pt-4 text-sm"><button className={link} onClick={() => ask(`the synced audio of ${b.title}`, b.chapters.map((c) => c.id))}>Delete all from this book</button></li>}
            </ul>
          </details>
        ))}
      </div>
      <dialog ref={dialog} aria-labelledby="unsync-title" className="w-[min(24rem,calc(100vw-2.5rem))] rounded-2xl bg-raised p-6 text-paper backdrop:bg-black/65">
        <h2 id="unsync-title" className="font-display text-lg font-semibold">Delete {doomed?.text}?</h2>
        <p className="mt-2 text-sm text-soft">Your books, notes and place stay. These chapters are only recorded again when you press Record on your laptop.</p>
        <p role="alert" className="mt-2 text-sm text-romantic">{error}</p>
        <div className="mt-5 flex items-center justify-end gap-6 text-sm">
          <button autoFocus onClick={() => dialog.current?.close()} className="ul tap">Keep it</button>
          <button disabled={busy} onClick={remove} className="ul tap text-romantic">{busy ? "Deleting…" : "Delete audio"}</button>
        </div>
      </dialog>
    </section>
  );
}
