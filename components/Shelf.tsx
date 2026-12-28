"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LibraryBig, Play, Plus, Search, Shuffle, Trash2 } from "lucide-react";
import { KIND } from "@/lib/discover";
import { api } from "@/lib/api";
import { removeSaved } from "@/lib/player/offline";
import { warmIfUseful } from "@/lib/player/studio";
import { groupSeries, type Series } from "@/lib/series";
import type { UpNext } from "@/lib/shelf";
import { MOODS, type BookStatus, type Mood, type ShelfBook } from "@/lib/types";
import { Cover } from "./Cover";
import { InstallHint } from "./InstallHint";
import { label, MOOD_COLOR } from "./mood";
import { SeriesDialog } from "./SeriesDialog";

const STATUSES: ["all" | BookStatus, string][] = [["all", "All"], ["new", "Not started"], ["listening", "Listening"], ["finished", "Finished"]];

function Bar({ value, tone = "var(--color-paper)" }: { value: number; tone?: string }) {
  const percent = Math.round(value * 100);
  return (
    <div role="progressbar" aria-label="Listened" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-[3px] overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full" style={{ width: `${value > 0 ? Math.max(2, percent) : 0}%`, background: tone }} />
    </div>
  );
}

function BookCard({ book: b, i, numbered, onDelete, onSeries }: { book: ShelfBook; i: number; numbered?: boolean; onDelete: (b: ShelfBook) => void; onSeries: (b: ShelfBook) => void }) {
  return (
    <li className="group relative animate-rise" style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}>
      <Link href={`/library/${b.id}`} className="block">
        <Cover title={b.title} className="shadow-lg shadow-black/40 transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:-rotate-1" />
        <h3 className="mt-3.5 line-clamp-2 text-sm font-medium leading-snug"><span className="ul">{b.title}</span></h3>
        <p className="mb-2.5 mt-1 text-xs text-soft">
          {numbered && `Book ${b.series!.number} · `}{b.status === "finished" ? "Finished" : b.totalChapters === 1 ? "1 chapter" : `${b.completedChapters} of ${b.totalChapters} chapters`} · {KIND[b.fileType]}
        </p>
        <Bar value={b.progress} tone={MOOD_COLOR[b.moodTags[0] ?? "neutral"]} />
      </Link>
      <div className="mt-2.5 flex items-center">
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-soft">
          {b.moodTags.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full" style={{ background: MOOD_COLOR[m] }} />{label(m)}</span>
          ))}
        </p>
        <button aria-label={`Series of ${b.title}`} onClick={() => onSeries(b)} className="-my-3 ml-auto grid size-11 shrink-0 place-items-center text-soft transition-colors hover:text-paper"><LibraryBig size={15} /></button>
        <button aria-label={`Delete ${b.title}`} onClick={() => onDelete(b)} className="-my-3 -mr-3 grid size-11 shrink-0 place-items-center text-soft transition-colors hover:text-romantic">
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}

export function Shelf({ userId, books, next }: { userId: string; books: ShelfBook[]; next: UpNext | null }) {
  const router = useRouter();
  useEffect(() => void warmIfUseful(), []);
  // Somebody else may have used this device before without logging out.
  useEffect(() => void removeSaved((c) => c.userId !== userId).catch(() => {}), [userId]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | BookStatus>("all");
  const [mood, setMood] = useState<Mood | null>(null);
  const [doomed, setDoomed] = useState<ShelfBook | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<ShelfBook | null>(null);
  const [changed, setChanged] = useState<Record<string, Series | null>>({}); // shown at once, before the page is fresh
  const askDelete = (b: ShelfBook) => { setDoomed(b); setError(""); dialog.current?.showModal(); };

  const mine = books.filter((b) => !removed.includes(b.id)).map((b) => (b.id in changed ? { ...b, series: changed[b.id] } : b));
  const shown = mine.filter(
    (b) =>
      b.title.toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === "all" || b.status === status) &&
      (!mood || b.moodTags.includes(mood)),
  );
  const { groups, loose } = groupSeries(shown);
  const moods = MOODS.filter((m) => mine.some((b) => b.moodTags.includes(m)));
  const feature = next && mine.find((b) => b.id === next.bookId);

  async function remove() {
    if (!doomed) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/books/${doomed.id}`, "DELETE");
      setRemoved((r) => [...r, doomed.id]);
      void removeSaved((c) => c.bookId === doomed.id).catch(() => {});
      dialog.current?.close();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (!mine.length) {
    return (
      <main className="mx-auto grid max-w-3xl items-center gap-10 px-5 py-14 sm:grid-cols-[auto_1fr] sm:px-8 sm:py-24">
        <div className="flex animate-rise">
          {["The Lamp", "Salt & Honey", "Night Train"].map((t, i) => (
            <Cover key={t} title={t} className={`w-24 shadow-xl shadow-black/50 ${i ? "-ml-10" : ""} ${["-rotate-6", "", "rotate-6"][i]}`} />
          ))}
        </div>
        <div className="animate-rise" style={{ animationDelay: "0.1s" }}>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Your shelf is ready</h1>
          <p className="mt-2 text-soft">Start with a free classic, or add your own PDF, Word file or spreadsheet.</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href="/discover" className="cta">Find a free book</Link>
            <Link href="/upload" className="ul tap text-sm">Upload your own</Link>
            <Link href="/write" className="ul tap text-sm">Write a story</Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
      <InstallHint className="mb-8" />
      {feature && next && (
        <section className="mb-10 grid animate-rise grid-cols-[5.5rem_1fr] items-center gap-5 rounded-2xl bg-panel p-5 sm:grid-cols-[9rem_1fr] sm:gap-8 sm:p-6">
          <Cover title={feature.title} className="shadow-xl shadow-black/40" />
          <div className="min-w-0">
            <p className="text-sm text-soft">{feature.status === "listening" ? "Pick up where you left off" : "Up next"}</p>
            <h2 className="mt-1 truncate font-display text-xl font-semibold sm:text-2xl">{feature.title}</h2>
            <p className="mt-1 truncate text-sm">{next.chapterTitle}</p>
            <p className="mt-3 hidden max-w-2xl font-read text-lg leading-snug text-soft sm:line-clamp-2">{next.excerpt}</p>
            <Link href={`/library/${feature.id}?chapter=${next.chapterNumber}`} className="cta mt-4 whitespace-nowrap">
              <Play size={14} fill="currentColor" /> {feature.status === "listening" ? "Continue" : "Start listening"}
            </Link>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Library</h1>
        <label className="relative min-w-48 flex-1 sm:max-w-64">
          <span className="sr-only">Search by title</span>
          <Search size={15} className="absolute left-0 top-1/2 -translate-y-1/2 text-soft" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles" className="field min-h-11 pl-6 text-sm" />
        </label>
        <Link href="/pick" className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper sm:ml-auto"><Shuffle size={15} /><span className="ul">Pick for me</span></Link>
        <Link href="/upload" className="cta"><Plus size={16} /> Upload a book</Link>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-6 pt-2 text-sm">
        {STATUSES.map(([value, text]) => (
          <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">{text}</button>
        ))}
        <span aria-hidden className="hidden h-4 w-px bg-line sm:block" />
        {moods.map((m) => (
          <button key={m} aria-pressed={mood === m} onClick={() => setMood(mood === m ? null : m)} className="tap inline-flex items-center gap-2 text-soft hover:text-paper aria-pressed:text-paper">
            <span className="size-2 rounded-full" style={{ background: MOOD_COLOR[m] }} />
            <span className="ul" aria-pressed={mood === m}>{label(m)}</span>
          </button>
        ))}
      </div>

      {shown.length ? (
        <>
        {groups.map((g) => (
          <section key={g.name} aria-label={`Series: ${g.name}`} className="mt-8 border-b border-line pb-8">
            <h2 className="font-display text-lg font-semibold">{g.name}</h2>
            <p className="mt-0.5 text-xs text-soft">Series, {g.books.filter((b) => b.status === "finished").length} of {g.books.length} finished</p>
            <ol className="mt-4 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-7">
              {g.books.map((b, i) => <BookCard key={b.id} book={b} i={i} numbered onDelete={askDelete} onSeries={setEditing} />)}
            </ol>
          </section>
        ))}
        {loose.length > 0 && <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-7">
          {loose.map((b, i) => <BookCard key={b.id} book={b} i={i} onDelete={askDelete} onSeries={setEditing} />)}
        </ul>}
        </>
      ) : (
        <div className="py-20 text-center text-soft">
          <p>No book matches that.</p>
          <button onClick={() => { setQuery(""); setStatus("all"); setMood(null); }} className="ul tap mt-3 text-paper">Show all books</button>
        </div>
      )}

      <p className="mt-14 border-t border-line pt-6 text-sm"><Link href="/account" className="ul tap text-soft hover:text-paper">Account settings</Link></p>

      {editing && (
        <SeriesDialog
          key={editing.id}
          book={editing}
          names={[...new Set(mine.flatMap((b) => (b.series ? [b.series.name] : [])))]}
          onSaved={(series) => { setChanged((c) => ({ ...c, [editing.id]: series })); router.refresh(); }}
          onClose={() => setEditing(null)}
        />
      )}
      <dialog ref={dialog} aria-labelledby="delete-title" className="w-[min(24rem,calc(100vw-2.5rem))] rounded-2xl bg-raised p-6 text-paper backdrop:bg-black/65">
        <h2 id="delete-title" className="font-display text-lg font-semibold">Delete “{doomed?.title}”?</h2>
        <p className="mt-2 text-sm text-soft">The book and your place in it are removed for good. The file on your device stays.</p>
        <p role="alert" className="mt-2 text-sm text-romantic">{error}</p>
        <div className="mt-5 flex items-center justify-end gap-6 text-sm">
          <button autoFocus onClick={() => dialog.current?.close()} className="ul tap">Keep it</button>
          <button disabled={busy} onClick={remove} className="ul tap text-romantic">{busy ? "Deleting…" : "Delete book"}</button>
        </div>
      </dialog>
    </main>
  );
}
