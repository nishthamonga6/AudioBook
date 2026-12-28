"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Bookmark, Download, Play, Trash2 } from "lucide-react";
import { BLANK, byChapter, toMarkdown, type MarkData } from "@/lib/marks";
import { unlockSpeaker } from "@/lib/player/speaker";
import { INK } from "./MarkSheet";
import { useMarks } from "./useMarks";

const KINDS = [
  ["All", () => true],
  ["Bookmarks", (m: MarkData) => m.bookmarked],
  ["Highlights", (m: MarkData) => Boolean(m.color)],
  ["Notes", (m: MarkData) => Boolean(m.note)],
] as const;

/** Phones get their share sheet, which can save to Files or send it on. Everything else downloads. */
async function hand(name: string, text: string) {
  if (navigator.maxTouchPoints > 1 && navigator.share) {
    const file = new File([text], name, { type: "text/markdown" });
    const asFile = navigator.canShare?.({ files: [file] });
    try {
      return await navigator.share(asFile ? { files: [file] } : { title: name, text });
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // closed without choosing
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Notes({ bookId, title }: { bookId: string; title: string }) {
  const { marks, error, save, reload } = useMarks(bookId);
  const [kind, setKind] = useState(0);
  const [removed, setRemoved] = useState<MarkData | null>(null);
  const shown = (marks ?? []).filter(KINDS[kind][1]);
  const day = () => new Date().toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
  const file = `${title.replace(/[^\p{L}\p{N} ]+/gu, "").trim().slice(0, 80) || "Book"} notes.md`;
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-2 sm:px-8">
      <Link href={`/library/${bookId}`} className="group inline-flex min-h-11 max-w-full items-center gap-2 text-sm text-soft hover:text-paper"><ArrowLeft size={15} className="shrink-0" /><span className="truncate">{title}</span></Link>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Notes</h1>
        {shown.length > 0 && <button onClick={() => void hand(file, toMarkdown(title, shown, day()))} className="cta ml-auto"><Download size={16} /> Export</button>}
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-romantic">{error} {!marks && <button onClick={reload} className="ul tap ml-2 text-paper">Try again</button>}</p>}
      {marks && marks.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-6 text-sm">
          {KINDS.map(([name, test], i) => (
            <button key={name} aria-pressed={kind === i} onClick={() => setKind(i)} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">{name} <span className="tabular-nums">{marks.filter(test).length}</span></button>
          ))}
        </div>
      )}
      {removed && (
        <p role="status" className="mt-6 flex items-center gap-4 rounded-xl bg-panel p-4 text-sm">
          Removed. <button onClick={() => { void save(removed); setRemoved(null); }} className="ul tap text-butter">Undo</button>
        </p>
      )}
      {!marks && !error && (
        <div role="status" aria-label="Loading your notes" className="mt-8 space-y-5">
          {[92, 70, 85].map((w) => <div key={w} className="h-14 animate-pulse rounded-lg bg-panel" style={{ width: `${w}%` }} />)}
        </div>
      )}
      {marks && !marks.length && (
        <div className="mt-8 animate-rise rounded-2xl bg-panel p-6">
          <h2 className="font-display text-lg font-semibold">No notes yet</h2>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">While you read, tap any sentence to bookmark it, highlight it in a colour or write a note. They all collect here.</p>
          <Link href={`/library/${bookId}`} className="cta mt-5">Open the book</Link>
        </div>
      )}
      {marks && marks.length > 0 && !shown.length && <p className="mt-10 text-soft">Nothing of this kind yet.</p>}
      <div className="mt-8 space-y-10">
        {byChapter(shown).map((chapter) => (
          <section key={chapter.id} aria-label={chapter.title}>
            <h2 className="font-display text-lg font-semibold leading-tight">{chapter.title}</h2>
            <ul className="mt-2 divide-y divide-line">
              {chapter.marks.map((m) => (
                <li key={m.line} className="flex items-start gap-2 py-2">
                  <Link
                    href={`/library/${bookId}?chapter=${m.chapterNumber}&line=${m.line}&play=1`}
                    prefetch={false}
                    onClick={unlockSpeaker} // an iPhone only allows sound that begins with a tap
                    aria-label={`Play from: ${m.quote}`}
                    className="group flex min-h-11 min-w-0 flex-1 gap-3 py-2"
                  >
                    <Play size={14} fill="currentColor" className="mt-1.5 shrink-0 text-butter" />
                    <span className="min-w-0">
                      <span className="line-clamp-4 border-l-[3px] pl-3 font-read text-lg leading-snug group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4" style={{ borderColor: m.color ? INK[m.color] : "transparent" }}>{m.quote}</span>
                      {m.note && <span className="mt-2 block whitespace-pre-wrap pl-[15px] text-sm leading-relaxed text-soft [overflow-wrap:anywhere]">{m.note}</span>}
                    </span>
                  </Link>
                  {m.bookmarked && <Bookmark size={16} fill="currentColor" aria-label="Bookmarked" className="mt-4 shrink-0 text-butter" />}
                  <button onClick={() => { setRemoved(m); void save({ ...m, ...BLANK }); }} aria-label={`Remove this note: ${m.quote.slice(0, 60)}`} className="-mr-3 grid size-11 shrink-0 place-items-center text-soft transition-colors hover:text-romantic"><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
