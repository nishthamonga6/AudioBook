"use client";
import { useState } from "react";
import { api } from "@/lib/api";

export const storeConsent = (aiConsent: boolean) => api("/api/account", "PATCH", { aiConsent });
const list = (names: string[]) => names.join(" and ");
const WHY = "It finds out who says each line and what they feel, so the voices have real emotion. It is also used for “Previously on…”, questions and the character map. Companies may keep what a free account sends and learn from it. If you say no, VoxBook guesses from single words, which is less accurate.";

/** Asked before any text of a book leaves VoxBook. */
export function AiQuestion({ companies, onAnswer }: { companies: string[]; onAnswer: (yes: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answer = (yes: boolean) => {
    setBusy(true);
    setError("");
    storeConsent(yes).then(() => onAnswer(yes), (e: Error) => {
      setBusy(false);
      setError(e.message);
    });
  };
  return (
    <section aria-label="Permission for AI" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
      <p>May VoxBook send text of your books to {list(companies)}?</p>
      <p className="mt-1.5 text-soft">{WHY}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <button disabled={busy} onClick={() => answer(true)} className="cta">Yes, allow it</button>
        <button disabled={busy} onClick={() => answer(false)} className="ul tap min-h-11">No, keep it here</button>
      </div>
      {error && <p role="alert" className="mt-3 text-romantic">{error}</p>}
    </section>
  );
}

/** In the account settings. */
export function AiSetting({ companies, initial }: { companies: string[]; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState("");
  const change = (next: boolean) => {
    setOn(next);
    setError("");
    storeConsent(next).catch((e: Error) => {
      setOn(!next);
      setError(e.message);
    });
  };
  return (
    <div className="mt-4 rounded-xl bg-panel p-5 text-sm">
      {companies.length ? (
        <>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} className="size-5 shrink-0 accent-butter" />
            VoxBook may send text of my books to {list(companies)}
          </label>
          <p className="mt-2 leading-relaxed text-soft">{WHY}</p>
        </>
      ) : <p className="leading-relaxed text-soft">No outside AI is set up, so the text of your books never leaves VoxBook.</p>}
      {error && <p role="alert" className="mt-2 text-romantic">{error}</p>}
    </div>
  );
}
