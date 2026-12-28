"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { maker } from "@/lib/player/maker";

const LABEL = "I am 18 or older, allow mature books";
async function store(mature: boolean) {
  await api("/api/account", "PATCH", { mature });
  if (mature) maker.freed(); // chapters that were waiting for this can be recorded now
}

/** In the account settings. */
export function MatureSetting({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState("");
  const change = (next: boolean) => {
    setOn(next);
    setError("");
    store(next).catch((e: Error) => {
      setOn(!next);
      setError(e.message);
    });
  };
  return (
    <div className="rounded-xl bg-panel p-5 text-sm">
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} className="size-5 shrink-0 accent-butter" />
        {LABEL}
      </label>
      <p className="mt-2 leading-relaxed text-soft">For all your books, on every device you log in to.</p>
      {error && <p role="alert" className="mt-2 text-romantic">{error}</p>}
    </div>
  );
}

/** The one time it is asked: at the first mature chapter. */
export function MatureQuestion({ onAllowed }: { onAllowed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allow = () => {
    setBusy(true);
    setError("");
    store(true).then(onAllowed, (e: Error) => {
      setBusy(false);
      setError(e.message);
    });
  };
  return (
    <section aria-label="Mature books" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
      <p>This chapter has mature scenes. You are asked once, for all your books and devices.</p>
      <button disabled={busy} onClick={allow} className="cta mt-4">{LABEL}</button>
      {error && <p role="alert" className="mt-3 text-romantic">{error}</p>}
    </section>
  );
}
