"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { MAX_SERIES_NAME, type Series } from "@/lib/series";
import type { ShelfBook } from "@/lib/types";

/** Which series a book belongs to, and where in it. */
export function SeriesDialog({ book, names, onSaved, onClose }: { book: ShelfBook; names: string[]; onSaved: (series: Series | null) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(book.series?.name ?? "");
  const [number, setNumber] = useState(String(book.series?.number ?? 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => dialog.current?.showModal(), []);
  async function save(series: Series | null) {
    setBusy(true);
    setError("");
    try {
      onSaved((await api<{ series: Series | null }>(`/api/books/${book.id}`, "PATCH", { series })).series);
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save({ name, number: Number(number) });
  };
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="series-title" className="w-[min(24rem,calc(100vw-2.5rem))] rounded-2xl bg-raised p-6 text-paper backdrop:bg-black/65">
      <form onSubmit={submit}>
        <h2 id="series-title" className="font-display text-lg font-semibold">Series of “{book.title}”</h2>
        <p className="mt-2 text-sm leading-relaxed text-soft">Books with the same series name stand together, in this order.</p>
        <label className="mt-4 block text-sm text-soft">Series name
          <input autoFocus required maxLength={MAX_SERIES_NAME} value={name} onChange={(e) => setName(e.target.value)} list="series-names" className="field mt-1 min-h-11 text-paper" />
        </label>
        <datalist id="series-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <label className="mt-4 block text-sm text-soft">Number in the series
          <input required type="number" inputMode="decimal" min={0} max={999} step={0.5} value={number} onChange={(e) => setNumber(e.target.value)} className="field mt-1 min-h-11 text-paper" />
        </label>
        <p role="alert" className="mt-3 text-sm text-romantic">{error}</p>
        <div className="mt-4 flex items-center gap-6 text-sm">
          {book.series && <button type="button" disabled={busy} onClick={() => save(null)} className="ul tap text-soft hover:text-paper">Not in a series</button>}
          <button type="button" onClick={() => dialog.current?.close()} className="ul tap ml-auto">Cancel</button>
          <button disabled={busy} className="cta">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
