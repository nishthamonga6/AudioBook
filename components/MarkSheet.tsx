"use client";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Play, X } from "lucide-react";
import { isBlank, BLANK, MARK_COLORS, MAX_NOTE, type MarkColor, type MarkState } from "@/lib/marks";
import { label } from "./mood";

export const INK: Record<MarkColor, string> = { yellow: "#f6d365", pink: "#ff8fa3", blue: "#6fc3df", green: "#8fd694" };

interface Props {
  line: number;
  quote: string;
  state: MarkState;
  /** Missing while there is nothing to play yet. */
  onPlay?: () => void;
  onChange: (next: MarkState) => Promise<boolean>;
  onClose: () => void;
}

/** What can be done with the sentence that was tapped. */
export function MarkSheet({ line, quote, state, onPlay, onChange, onClose }: Props) {
  const [note, setNote] = useState(state.note);
  const [saved, setSaved] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    // Keep the sentence itself above the sheet.
    const hidden = (document.querySelector(`[data-line="${line}"]`)?.getBoundingClientRect().bottom ?? 0) - (box.current?.getBoundingClientRect().top ?? 0) + 16;
    if (hidden > 0) window.scrollBy({ top: hidden, behavior: "smooth" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [onClose, line]);
  const changed = note.trim() !== state.note.trim();
  // A typed note is kept when something else is pressed.
  const set = (patch: Partial<MarkState>) => onChange({ ...state, note, ...patch });
  // However the sheet goes away, a note that was typed is kept.
  const leave = useRef(() => {});
  leave.current = () => { if (changed) void set({}); };
  useEffect(() => () => leave.current(), []);
  return (
    <section
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-label="Bookmark, highlight or note"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-h-[80dvh] max-w-xl overflow-y-auto rounded-t-2xl bg-panel px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl shadow-black/70 ring-1 ring-line outline-none sm:bottom-4 sm:rounded-2xl lg:left-[17.5rem]"
    >
      <div className="flex items-start gap-3">
        <p className="line-clamp-2 min-w-0 flex-1 pt-2.5 font-read text-base leading-snug text-soft">{quote}</p>
        <button onClick={onClose} aria-label="Close" className="-mr-3 grid size-11 shrink-0 place-items-center text-soft hover:text-paper"><X size={18} /></button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        {onPlay && <button onClick={() => { onPlay(); onClose(); }} className="cta"><Play size={14} fill="currentColor" /> Play from here</button>}
        <button aria-pressed={state.bookmarked} onClick={() => set({ bookmarked: !state.bookmarked })} className="group inline-flex min-h-11 items-center gap-2 text-sm">
          <Bookmark size={18} className={state.bookmarked ? "text-butter" : "text-soft"} fill={state.bookmarked ? "currentColor" : "none"} />
          <span className="ul">{state.bookmarked ? "Bookmarked" : "Bookmark"}</span>
        </button>
      </div>
      <div role="group" aria-label="Highlight colour" className="-ml-2 mt-2 flex items-center">
        {MARK_COLORS.map((c) => (
          <button key={c} aria-label={`${label(c)} highlight`} aria-pressed={state.color === c} onClick={() => set({ color: state.color === c ? null : c })} className="grid size-12 place-items-center">
            <span className="grid size-7 place-items-center rounded-full text-ink transition-transform hover:scale-110" style={{ background: INK[c] }}>{state.color === c && <Check size={16} strokeWidth={3} />}</span>
          </button>
        ))}
        {!isBlank(state) && <button onClick={() => { setNote(""); void onChange(BLANK); }} className="ul tap ml-auto text-sm text-soft hover:text-paper">Remove all</button>}
      </div>
      <label className="mt-2 block text-sm text-soft">
        Note
        <textarea value={note} onChange={(e) => { setNote(e.target.value); setSaved(false); }} rows={2} maxLength={MAX_NOTE} placeholder="What do you want to remember?" className="field mt-1 resize-none text-base text-paper" />
      </label>
      <div className="mt-3 flex min-h-11 items-center gap-4 text-sm">
        {changed ? <button onClick={async () => setSaved(await set({}))} className="cta">Save note</button> : saved && <p role="status" className="text-soft">Saved</p>}
      </div>
    </section>
  );
}
