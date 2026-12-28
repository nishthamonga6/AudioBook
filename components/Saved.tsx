"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Play, Trash2, WifiOff } from "lucide-react";
import { ambientBytes, removeSaved, savedChapters, savedProgress, type SavedChapter } from "@/lib/player/offline";
import { Cover } from "./Cover";
import { Header } from "./Header";
import { InstallHint } from "./InstallHint";
import { Reader } from "./Reader";
import { megabytes } from "./SaveOffline";
import { Synced } from "./Synced";

const online = {
  subscribe(fn: () => void) {
    window.addEventListener("online", fn);
    window.addEventListener("offline", fn);
    return () => {
      window.removeEventListener("online", fn);
      window.removeEventListener("offline", fn);
    };
  },
  get: () => navigator.onLine,
};

/** Everything kept on this device, and a reader for it that needs no internet. */
export function Saved() {
  const list = useSyncExternalStore(savedChapters.subscribe, savedChapters.get, () => null);
  const connected = useSyncExternalStore(online.subscribe, online.get, () => true);
  const [reading, setReading] = useState<{ book: string; chapter: number } | null>(null);
  const [music, setMusic] = useState(0);
  const [error, setError] = useState("");

  // The address says what is open, so the back button and a reload do what people expect.
  useEffect(() => {
    const look = () => {
      const query = new URLSearchParams(location.search);
      const book = query.get("book");
      setReading(book ? { book, chapter: Number(query.get("chapter")) } : null);
    };
    look();
    window.addEventListener("popstate", look);
    return () => window.removeEventListener("popstate", look);
  }, []);
  useEffect(() => void ambientBytes().then(setMusic, () => {}), [list]);

  const books = useMemo(() => {
    const groups = new Map<string, SavedChapter[]>();
    for (const c of list ?? []) groups.set(c.bookId, [...(groups.get(c.bookId) ?? []), c]);
    return [...groups.values()];
  }, [list]);
  const open = (c: SavedChapter) => {
    window.history.pushState(null, "", `/saved?book=${c.bookId}&chapter=${c.meta.chapterNumber}`);
    setReading({ book: c.bookId, chapter: c.meta.chapterNumber });
  };
  const back = useCallback(() => {
    window.history.replaceState(null, "", "/saved");
    setReading(null);
  }, []);
  const remove = (match: (c: SavedChapter) => boolean) => {
    setError("");
    removeSaved(match).catch(() => setError("That could not be removed. Try again."));
  };

  const book = reading && books.find(([c]) => c.bookId === reading.book);
  if (book) return <SavedReader key={reading.book} chapters={book} start={reading.chapter} onBack={back} />;

  const used = (list ?? []).reduce((n, c) => n + c.bytes, 0) + (list?.length ? music : 0);
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
        {!connected && <p role="status" className="mb-6 flex items-center gap-3 rounded-xl bg-panel p-4 text-sm"><WifiOff size={16} className="shrink-0 text-butter" /> You are offline. These chapters still play.</p>}
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Saved on this device</h1>
          {used > 0 && <p className="text-sm text-soft">{megabytes(used)} used</p>}
          {(list?.length ?? 0) > 1 && <button onClick={() => remove(() => true)} className="ul tap text-sm text-soft hover:text-paper">Remove all</button>}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-romantic">{error}</p>}
        {list && !list.length && (
          <div className="mt-8 animate-rise rounded-2xl bg-panel p-6">
            <h2 className="font-display text-lg font-semibold">Nothing saved yet</h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">
              Open a chapter that is recorded and press <span className="text-paper">Save offline</span>. It then plays here on a plane or anywhere without internet. Chapters are recorded on a computer with <span className="text-paper">Record for all devices</span>.
            </p>
            {connected && <Link href="/library" className="cta mt-5">Go to your library</Link>}
          </div>
        )}
        <div className="mt-8 space-y-10">
          {books.map((chapters) => (
            <section key={chapters[0].bookId} aria-label={chapters[0].bookTitle} className="grid animate-rise grid-cols-[4.5rem_1fr] gap-5 sm:grid-cols-[7rem_1fr] sm:gap-8">
              <Cover title={chapters[0].bookTitle} className="self-start shadow-lg shadow-black/40" />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold leading-tight">{chapters[0].bookTitle}</h2>
                <ul className="mt-3 divide-y divide-line">
                  {chapters.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <button onClick={() => open(c)} className="group flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left text-sm">
                        <Play size={14} fill="currentColor" className="shrink-0 text-butter" />
                        <span className="min-w-0">
                          <span className="ul">{c.meta.title}</span>
                          <span className="mt-0.5 block text-xs text-soft">{c.meta.minutes} min, {megabytes(c.bytes)}</span>
                        </span>
                      </button>
                      <button onClick={() => remove((x) => x.id === c.id)} aria-label={`Remove ${c.meta.title} from this device`} className="-mr-3 grid size-11 shrink-0 place-items-center text-soft transition-colors hover:text-romantic"><Trash2 size={15} /></button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>
        {connected && <Synced />}
        <InstallHint className="mt-10" />
      </main>
    </>
  );
}

function SavedReader({ chapters, start, onBack }: { chapters: SavedChapter[]; start: number; onBack: () => void }) {
  // Fixed when the book opens: the reader starts over if its list changes.
  const [metas, setMetas] = useState<SavedChapter["meta"][] | null>(null);
  const [first] = useState(chapters);
  useEffect(() => {
    let live = true;
    void Promise.all(first.map(async (c) => ({ ...c.meta, recorded: true, isCompleted: (await savedProgress(c.id))?.isCompleted ?? c.meta.isCompleted }))).then((m) => live && setMetas(m));
    return () => { live = false; };
  }, [first]);
  const offline = useMemo(() => ({ onBack }), [onBack]);
  if (!metas) return null;
  const { bookId, userId, bookTitle } = first[0];
  return <Reader bookId={bookId} userId={userId} title={bookTitle} chapters={metas} startId={(metas.find((m) => m.chapterNumber === start) ?? metas[0]).id} offline={offline} />;
}
