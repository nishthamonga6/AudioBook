"use client";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Bookmark, Check, List, MessageSquareText, NotebookPen, X } from "lucide-react";
import { api } from "@/lib/api";
import { BLANK, type MarkData } from "@/lib/marks";
import { direct, madeWith, MEN, withScenePauses, type Cast } from "@/lib/player/direction";
import { spokenText } from "@/lib/player/heat";
import { NarrationEngine, type PlayerState, type Provider } from "@/lib/player/engine";
import { maker } from "@/lib/player/maker";
import { showOnLockScreen } from "@/lib/player/lock-screen";
import { openRecording, removeSaved, savedData, saveProgress } from "@/lib/player/offline";
import { speaker } from "@/lib/player/speaker";
import { studioClip, studioReady, studioSupported, warmStudio } from "@/lib/player/studio";
import type { ChapterData, ChapterMeta, Score, Segment } from "@/lib/types";
import { Cover } from "./Cover";
import { INK, MarkSheet } from "./MarkSheet";
import { MOOD_COLOR } from "./mood";
import { Player } from "./Player";
import { Recording } from "./Recording";
import { SaveOffline } from "./SaveOffline";
import { useMarks } from "./useMarks";

interface Props {
  bookId: string;
  userId: string;
  title: string;
  chapters: ChapterMeta[];
  startId: string;
  /** Open at this sentence, as the Notes page asks for. */
  startAt?: { line: number; play: boolean };
  provider: Provider;
  /** Reading only what is saved on this device, as the Saved page does. */
  offline?: { onBack: () => void };
}

const EMPTY: PlayerState = { status: "idle", index: 0, fraction: 0, speed: 1, provider: "browser", notice: null };
const noop = () => () => {};

/** Paragraphs of the chapter. Only re-renders when the spoken segment or a mark changes. */
const Page = memo(function Page({ segments, active, picked, marks, onPick }: { segments: Segment[]; active: number; picked: number | null; marks: Map<number, MarkData>; onPick: (i: number) => void }) {
  const paragraphs = useMemo(() => {
    const groups: { key: number; items: { s: Segment; i: number }[] }[] = [];
    segments.forEach((s, i) => {
      if (groups.at(-1)?.key !== s.paragraph) groups.push({ key: s.paragraph, items: [] });
      groups.at(-1)!.items.push({ s, i });
    });
    return groups;
  }, [segments]);
  const current = active >= 0 ? segments[active]?.paragraph : -1;
  return (
    <div className="space-y-5 font-read text-[1.2rem] leading-[1.65]">
      {paragraphs.map(({ key, items }) => {
        const on = key === current;
        return (
          <p
            key={key}
            data-active={on || undefined}
            className="border-l-2 pl-4 transition-[color,border-color] duration-500 sm:-ml-[18px]"
            style={{ borderColor: on ? MOOD_COLOR[segments[active].mood] : "transparent", color: on ? "var(--color-paper)" : active >= 0 ? "#a3a5ad" : "#d5d4d0" }}
          >
            {items.map(({ s, i }) => {
              const mark = marks.get(i);
              return (
                <span
                  key={i}
                  data-line={i}
                  onClick={() => { if (!window.getSelection()?.toString()) onPick(i); }}
                  className={`cursor-pointer rounded-[3px] box-decoration-clone decoration-1 underline-offset-[6px] hover:underline ${i === picked ? "outline-2 outline-offset-2 outline-butter" : ""}`}
                  style={{
                    ...(i === active ? { textDecoration: "underline", textDecorationColor: MOOD_COLOR[s.mood], textDecorationThickness: "2px" } : {}),
                    ...(mark?.color ? { background: `color-mix(in srgb, ${INK[mark.color]} 30%, transparent)`, color: "var(--color-paper)" } : {}),
                  }}
                >
                  {mark?.bookmarked && <Bookmark size={15} fill="currentColor" aria-label="Bookmarked" className="mr-1 inline -translate-y-0.5 text-butter" />}
                  {s.text}
                  {mark?.note && <MessageSquareText size={15} aria-label="Has a note" className="ml-1 inline -translate-y-0.5 text-butter" />}{" "}
                </span>
              );
            })}
          </p>
        );
      })}
    </div>
  );
});

export function Reader({ bookId, userId, title, chapters: initial, startId, startAt, provider, offline }: Props) {
  const saved = Boolean(offline);
  const cover = useRef<HTMLDivElement>(null);
  const [chapters, setChapters] = useState(initial);
  const [currentId, setCurrentId] = useState(startId);
  const [data, setData] = useState<ChapterData | null>(null);
  const [lines, setLines] = useState<Segment[]>([]); // what is shown and read; the AI may refine it
  const [score, setScore] = useState<Score[]>([]);
  const latest = useRef<{ lines: Segment[]; version: string }>({ lines: [], version: "0" });
  const engineRef = useRef<NarrationEngine | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [engine, setEngine] = useState<NarrationEngine | null>(null);
  const [drawer, setDrawer] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const autoplay = useRef(startAt?.play ?? false);
  const target = useRef(startAt ? { id: startId, line: startAt.line } : null);
  const [picked, setPicked] = useState<number | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]); // chapters passed over because they are not narrated
  const lastAt = useRef(-1);
  const prefs = useRef({ speed: 1, provider });
  const [cast, setCast] = useState<Cast>({ narrator: "auto", man: "manly" });
  const castRef = useRef(cast);
  const sample = useRef<HTMLAudioElement | null>(null);
  const [voices, setVoices] = useState<Provider[] | null>(null); // null while checking the device
  const scrolledAt = useRef(0);
  const [handheld, setHandheld] = useState(false);
  const live = useRef(false); // on a computer: "Expressive" was picked by hand, so do not play recordings
  const [basic, setBasic] = useState(false); // on a phone: the listener accepts the device's own voice
  const useTape = useRef(false); // phones and tablets play recordings where there are any

  const notes = useMarks(bookId, saved);
  const marked = useMemo(() => new Map((notes.marks ?? []).filter((m) => m.chapterId === currentId).map((m) => [m.line, m])), [notes.marks, currentId]);

  const position = chapters.findIndex((c) => c.id === currentId);
  const chapter = chapters[position];
  const state = useSyncExternalStore(engine?.subscribe ?? noop, engine?.getState ?? (() => EMPTY), () => EMPTY);
  const started = state.status !== "idle" || state.index > 0 || state.fraction > 0;

  const open = useCallback((id: string, play: boolean) => {
    autoplay.current = play;
    setSkipped([]);
    setDrawer(false);
    setCurrentId(id);
  }, []);

  // Decide on the voices once: the saved choice, else the best this device can do.
  useEffect(() => {
    if (saved) {
      useTape.current = true;
      setHandheld(navigator.maxTouchPoints > 1);
      setVoices(["browser"]);
      return;
    }
    let live = true;
    studioSupported().then((studio) => {
      if (!live) return;
      // An iPad says it is a Mac, but only one of them has a touch screen.
      useTape.current = navigator.maxTouchPoints > 1;
      setHandheld(useTape.current);
      const list: Provider[] = [...(provider === "elevenlabs" ? (["elevenlabs"] as const) : []), ...(studio ? (["studio"] as const) : []), "browser"];
      const saved = localStorage.getItem("voxbook-voice") as Provider | null;
      prefs.current.provider = saved && list.includes(saved) ? saved : list[0];
      const man = localStorage.getItem("voxbook-man") ?? "";
      castRef.current = {
        narrator: "auto", // never remembered: one saved choice would read every chapter of every book
        man: man in MEN ? (man as Cast["man"]) : "manly",
      };
      setCast(castRef.current);
      setVoices(list);
      if (prefs.current.provider === "studio") void warmStudio(true);
    });
    return () => { live = false; };
  }, [provider, saved]);

  const chooseVoices = useCallback((p: Provider) => {
    useTape.current = p === "recording";
    live.current = p === "studio";
    if (p !== "recording") localStorage.setItem("voxbook-voice", p);
    engine?.setProvider(p);
  }, [engine]);
  const chooseCast = useCallback((change: Partial<Cast>) => {
    castRef.current = { ...castRef.current, ...change };
    setCast(castRef.current);
    localStorage.setItem("voxbook-man", castRef.current.man);
    if (!engine || !(engine.state.provider === "studio" || (engine.state.provider === "recording" && voices?.includes("studio")))) return;
    const reading = engine.state.status === "playing" || engine.state.status === "loading";
    engine.setProvider("studio"); // remakes the lines, and carries on if it was reading
    if (reading || !change.man) return engine.prepare();
    // Not reading: say something in the new voice, so the choice can be heard.
    const line = [{ text: "You really thought I was going to let you walk away from me?", pov: "male" as const, mood: "neutral" as const, rate: 0.97, pauseAfterMs: 0, paragraph: 0 }];
    const player = (sample.current ??= new Audio());
    player.pause();
    const wanted = change.man;
    studioClip(line[0].text, direct(line, 0, castRef.current), true).then((blob) => {
      if (castRef.current.man !== wanted || (engine.state.status === "playing")) return;
      const url = URL.createObjectURL(blob);
      player.src = url;
      player.onended = () => URL.revokeObjectURL(url);
      void player.play().catch(() => {});
    }, () => {});
    engine.prepare();
  }, [engine, voices]);
  useEffect(() => { if (state.status === "playing") sample.current?.pause(); }, [state.status]);
  useEffect(() => () => sample.current?.pause(), []);
  const speaking = state.provider === "studio" && (state.status === "playing" || state.status === "loading");
  useEffect(() => {
    maker.hold(speaking);
    return () => maker.hold(false);
  }, [speaking]);

  // Load the chapter. The first visit also analyses it, which can take a few seconds with AI.
  useEffect(() => {
    let live = true;
    setData(null);
    setPicked(null);
    setError("");
    window.scrollTo({ top: 0 });
    const number = initial.find((c) => c.id === currentId)?.chapterNumber;
    window.history.replaceState(null, "", saved ? `/saved?book=${bookId}&chapter=${number}` : `?chapter=${number}`);
    const show = (d: ChapterData) => {
      latest.current = { lines: withScenePauses(d.segments), version: d.version };
      setLines(latest.current.lines);
      setScore(d.score);
    };
    const analyse = (chapterId: string, quick: boolean) => api<ChapterData>("/api/analyze-chapter", "POST", { chapterId, quick });
    let later: ReturnType<typeof setTimeout> | undefined;
    const at = initial.findIndex((c) => c.id === currentId);
    const forward = at > lastAt.current;
    /** Listening goes on with the next chapter. False when this is the last one. */
    const passOver = () => {
      if (!initial[at + 1]) return false;
      setSkipped((list) => [...list, initial[at].title]);
      setCurrentId(initial[at + 1].id);
      return true;
    };
    (async () => {
      // A saved chapter also opens when the internet is gone.
      const kept = () => savedData(currentId);
      const online = saved ? null : await analyse(currentId, true).catch(async (e: Error) => (await kept()) ?? Promise.reject(e));
      const first = online ?? (await kept());
      if (!live) return;
      if (!first) throw new Error("This chapter is no longer saved on this device.");
      if (first.blocked) void removeSaved((c) => c.id === first.id).catch(() => {});
      if (first.blocked && autoplay.current && !target.current && forward && passOver()) return;
      show(first);
      setData(first);
      if (saved) return;
      if (first.pending) {
        // Listening can start now; the AI's better casting slides in when it is done.
        const better = await analyse(currentId, false).catch(() => null);
        if (!live) return;
        if (better?.blocked) {
          const { status } = engineRef.current?.state ?? EMPTY;
          autoplay.current = status === "playing" || status === "loading";
          if (!autoplay.current || !passOver()) setData(better);
        }
        else if (better && (better.source === "llm" || better.version !== first.version)) {
          show(better);
          engineRef.current?.relabel(latest.current.lines);
        }
      }
      // Then have the next chapter ready too, without crowding the AI's per-minute limit.
      const next = initial[initial.findIndex((c) => c.id === currentId) + 1];
      if (next) later = setTimeout(() => void analyse(next.id, false).catch(() => {}), 15_000);
    })().catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
      lastAt.current = at;
      clearTimeout(later);
    };
  }, [currentId, attempt, initial, saved, bookId]);

  const markDone = useCallback((id: string, isCompleted: boolean, extra = {}) => {
    setChapters((list) => list.map((c) => (c.id === id ? { ...c, isCompleted } : c)));
    saveProgress(id, { isCompleted, ...extra }).catch((e: Error) => {
      setChapters((list) => list.map((c) => (c.id === id ? { ...c, isCompleted: !isCompleted } : c)));
      setError(e.message);
    });
  }, []);

  const setRecorded = useCallback((id: string, recorded: boolean) => setChapters((list) => list.map((c) => (c.id === id ? { ...c, recorded, made: recorded ? madeWith(castRef.current) : undefined } : c))), []);
  // A phone's own voice sounds nothing like the cast, so it only reads when somebody asks for it.
  const waiting = handheld && !saved && !basic && Boolean(data && !data.blocked && !data.audio) && provider !== "elevenlabs";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      api<ChapterData>("/api/analyze-chapter", "POST", { chapterId: currentId, quick: true }).then((d) => d.audio && (setRecorded(currentId, true), setAttempt((n) => n + 1)), () => {});
    }, 30_000);
    return () => clearInterval(timer);
  }, [waiting, currentId, setRecorded]);

  // One engine per chapter, plus saving the position while it plays.
  useEffect(() => {
    if (!voices || !data || data.blocked || !data.segments.length || waiting) return;
    audio.current ??= speaker();
    const e = new NarrationEngine(
      latest.current.lines,
      {
        studio: (i, urgent) => studioClip(spokenText(latest.current.lines, i), direct(latest.current.lines, i, castRef.current), urgent),
        elevenlabs: async (i) => {
          const res = await fetch(`/api/synthesize?chapterId=${data.id}&segment=${i}&v=${latest.current.version}`);
          if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The voice service did not answer.");
          return res.blob();
        },
      },
      audio.current,
      { ready: studioReady, warm: () => void warmStudio() },
      data.audio && { audio: data.audio, load: () => openRecording(data.id, data.audio!) },
      // The same file everywhere. A computer only makes the voices live when the recording is missing or out of date.
      { startAt: data.lastPositionSeconds, ...prefs.current, ...(data.audio && (useTape.current || (!live.current && prefs.current.provider === "studio" && data.audio.made === madeWith(castRef.current))) ? { provider: "recording" as const } : {}) },
    );
    let stored = Math.round(e.seconds);
    const save = () => {
      const now = Math.round(e.seconds);
      if (now === stored || e.state.status === "ended") return;
      stored = now;
      saveProgress(data.id, { lastPositionSeconds: now }).catch(() => { stored = -1; });
    };
    let last = e.state.status;
    const unsubscribe = e.subscribe(() => {
      prefs.current = { speed: e.state.speed, provider: e.state.provider === "recording" ? prefs.current.provider : e.state.provider };
      if (e.state.status !== last) {
        last = e.state.status;
        if (last === "paused") save();
      }
    });
    const timer = setInterval(save, 8000);
    window.addEventListener("pagehide", save);
    e.onEnded = () => {
      markDone(data.id, true, { lastPositionSeconds: 0 });
      const at = initial.findIndex((c) => c.id === data.id);
      if (initial[at + 1]) open(initial[at + 1].id, true);
    };
    setEngine(e);
    engineRef.current = e;
    const line = target.current?.id === data.id && target.current.line < latest.current.lines.length ? target.current.line : null;
    target.current = null;
    if (line !== null) e.jumpTo(line, autoplay.current);
    else if (autoplay.current) e.play();
    else if (studioReady() || e.state.provider === "recording") e.prepare();
    else if (prefs.current.provider === "studio") void warmStudio(true).then(() => engineRef.current === e && e.prepare());
    autoplay.current = false;
    return () => {
      save();
      clearInterval(timer);
      window.removeEventListener("pagehide", save);
      unsubscribe();
      e.destroy();
      setEngine(null);
      if (engineRef.current === e) engineRef.current = null;
    };
  }, [data, voices, initial, markDone, open, waiting]);

  const turn = useRef({ previous: null as (() => void) | null, next: null as (() => void) | null });
  useEffect(() => (engine ? showOnLockScreen(engine, { title: chapter.title, book: title, cover: cover.current }, turn.current) : undefined), [engine, chapter.title, title]);

  // Keep the spoken paragraph in view, unless the reader has just scrolled away.
  useEffect(() => {
    const touch = () => { scrolledAt.current = Date.now(); };
    window.addEventListener("wheel", touch, { passive: true });
    window.addEventListener("touchmove", touch, { passive: true });
    return () => {
      window.removeEventListener("wheel", touch);
      window.removeEventListener("touchmove", touch);
    };
  }, []);
  // On a phone without a recording there is nothing to play yet, but the sentence can still be shown.
  useEffect(() => {
    if (!waiting || target.current?.id !== currentId) return;
    const { line } = target.current;
    document.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "center" });
    setPicked(line);
  }, [waiting, currentId]);
  const paragraph = started ? lines[state.index]?.paragraph : undefined;
  useEffect(() => {
    if (paragraph === undefined || Date.now() - scrolledAt.current < 5000) return;
    document.querySelector("[data-active]")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [paragraph, engine]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDrawer(false);
      const el = ev.target as HTMLElement;
      if (!engine || ev.metaKey || ev.ctrlKey || ev.altKey || el.closest("input, select, button, a, textarea")) return;
      if (ev.key === " ") engine.toggle();
      else if (ev.key === "ArrowLeft") engine.skip(-15);
      else if (ev.key === "ArrowRight") engine.skip(15);
      else return;
      ev.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine]);

  const go = (step: number) => (chapters[position + step] ? () => open(chapters[position + step].id, true) : null);
  turn.current.previous = go(-1);
  turn.current.next = go(1);
  const closeSheet = useCallback(() => setPicked(null), []);
  const jump = useCallback((i: number) => engine?.jumpTo(i, true), [engine]);
  const segment = data && !data.blocked ? lines[state.index] : undefined;
  const tone = MOOD_COLOR[segment?.mood ?? "neutral"];
  const done = chapters.filter((c) => c.isCompleted).length;

  return (
    <div className="lg:grid lg:grid-cols-[17.5rem_1fr]">
      {drawer && <div onClick={() => setDrawer(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[17.5rem] flex-col bg-panel transition-[translate,visibility] duration-300 lg:sticky lg:top-0 lg:z-10 lg:h-dvh lg:visible lg:translate-x-0 ${drawer ? "" : "invisible -translate-x-full"}`}
      >
        <div className="flex items-start gap-4 p-5">
          <div ref={cover} className="w-16 shrink-0"><Cover title={title} /></div>
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-3 font-display font-semibold leading-tight">{title}</h1>
            <p className="mt-1.5 text-xs text-soft">{done} of {chapters.length} finished</p>
          </div>
          <button onClick={() => setDrawer(false)} aria-label="Close chapters" className="-m-3 grid size-11 shrink-0 place-items-center text-soft lg:hidden"><X size={18} /></button>
        </div>
        <nav aria-label="Chapters" className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 pb-32 pt-3">
          <ol>
            {chapters.map((c) => {
              const here = c.id === currentId;
              return (
                <li key={c.id} className="flex items-start gap-1">
                  <button
                    onClick={() => markDone(c.id, !c.isCompleted)}
                    aria-label={`${c.title}: mark as ${c.isCompleted ? "not finished" : "finished"}`}
                    aria-pressed={c.isCompleted}
                    className="group/check grid size-11 shrink-0 place-items-center lg:size-9"
                  >
                    <span className={`grid size-4 place-items-center rounded-full border transition-colors ${c.isCompleted ? "border-butter bg-butter text-ink" : "border-[#5a5e6a] text-transparent group-hover/check:border-butter"}`}>
                      <Check size={11} strokeWidth={3.5} />
                    </span>
                  </button>
                  <button onClick={() => open(c.id, false)} aria-current={here ? "true" : undefined} className={`group min-h-11 min-w-0 flex-1 py-2 text-left text-sm leading-snug ${here ? "text-paper" : "text-soft hover:text-paper"}`}>
                    <span className="ul" aria-current={here ? "page" : undefined}>{c.title}</span>
                    <span className="mt-0.5 block text-xs text-soft">{c.minutes} min{c.recorded && " · on all devices"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </aside>

      <main className="min-w-0 px-5 pb-56 pt-5 sm:px-8 sm:pb-44">
        <div className="flex items-center justify-between text-sm">
          {offline ? (
            <button onClick={offline.onBack} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper"><ArrowLeft size={15} /><span className="ul">Saved</span></button>
          ) : (
            <Link href="/library" className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper"><ArrowLeft size={15} /><span className="ul">Library</span></Link>
          )}
          {!offline && <Link href={`/library/${bookId}/notes`} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper"><NotebookPen size={15} /><span className="ul">Notes{notes.marks?.length ? ` ${notes.marks.length}` : ""}</span></Link>}
          <button onClick={() => setDrawer(true)} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper lg:hidden"><List size={16} /><span className="ul">Chapters</span></button>
        </div>
        <article className="mx-auto max-w-[40rem] pt-7 sm:pt-11">
          <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight">{chapter.title}</h2>
          <p className="mb-8 mt-2 text-sm text-soft">
            Chapter {position + 1} of {chapters.length} · about {chapter.minutes} min
          </p>
          {!offline && voices && data && !data.blocked && (
            <Recording chapter={chapter} chapters={chapters} canMake={voices.includes("studio")} handheld={handheld} cast={cast} onChange={setRecorded} />
          )}
          {waiting && (
            <section aria-label="Not recorded yet" className="mb-8 rounded-xl bg-panel p-4 text-sm leading-relaxed">
              <p className="font-medium">This chapter is not on your phone yet</p>
              <p className="mt-1 text-soft">Open this book in VoxBook on your computer and leave it open. It records the chapter by itself, and it appears here with the same voices.</p>
              <button onClick={() => setBasic(true)} className="ul tap mt-4 text-soft hover:text-paper">Read it now with this phone&apos;s own voice</button>
            </section>
          )}
          {!offline && data && !data.blocked && chapter.recorded && <SaveOffline key={chapter.id} from={{ userId, bookId, bookTitle: title, meta: chapter }} audio={data.audio} />}
          {error && (
            <p role="alert" className="mb-6 text-sm text-romantic">
              {error} {!data && <button onClick={() => setAttempt((n) => n + 1)} className="ul tap ml-2 text-paper">Try again</button>}
            </p>
          )}
          {skipped.length > 0 && <p role="status" className="mb-6 text-sm text-soft">Skipped, because VoxBook does not narrate {skipped.length > 1 ? "them" : "it"}: {skipped.join(", ")}</p>}
          {notes.error && <p role="alert" className="mb-6 text-sm text-romantic">{notes.error} {!notes.marks && <button onClick={notes.reload} className="ul tap ml-2 text-paper">Try again</button>}</p>}
          {data?.notice && <p role="status" className="mb-6 text-sm text-soft">{data.notice}</p>}
          {data?.blocked && data.source === "rules" ? (
            <p role="status" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
              VoxBook could not finish checking this chapter, so it is not read out yet. <button onClick={() => setAttempt((n) => n + 1)} className="ul tap ml-1 text-butter">Check again</button>
            </p>
          ) : data?.blocked ? (
            <div role="status" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
              <p>VoxBook does not narrate this chapter. It seems to mix sexual content with someone under 18.</p>
              {chapters[position + 1] && <button onClick={() => open(chapters[position + 1].id, false)} className="cta mt-4">Go to the next chapter</button>}
            </div>
          ) : data ? (
            <div className="animate-rise"><Page segments={lines} active={started ? state.index : -1} picked={picked} marks={marked} onPick={offline ? jump : setPicked} /></div>
          ) : (
            !error && (
              <div role="status" aria-label="Casting the voices" className="space-y-6">
                <p className="text-sm text-soft">Casting the voices…</p>
                {[100, 94, 97, 60, 0, 98, 92, 45].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-panel" style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }} />)}
              </div>
            )
          )}
        </article>
      </main>

      {picked !== null && lines[picked] && data && !data.blocked && (
        <MarkSheet
          key={`${currentId}:${picked}`}
          line={picked}
          quote={lines[picked].text}
          state={marked.get(picked) ?? BLANK}
          onPlay={engine ? () => jump(picked) : undefined}
          onChange={({ bookmarked, color, note }) => notes.save({ chapterId: currentId, chapterNumber: chapter.chapterNumber, chapterTitle: chapter.title, line: picked, quote: lines[picked].text, bookmarked, color, note })}
          onClose={closeSheet}
        />
      )}
      <Player
        engine={engine}
        state={state}
        segment={segment}
        tone={tone}
        score={score[state.index] ?? "neutral"}
        voices={[...(data?.audio ? (["recording"] as const) : []), ...(voices ?? [])]}
        cast={cast}
        onVoices={chooseVoices}
        onCast={chooseCast}
        hasPrevious={position > 0}
        hasNext={position < chapters.length - 1}
        onPrevious={() => open(chapters[position - 1].id, state.status === "playing")}
        onNext={() => open(chapters[position + 1].id, state.status === "playing")}
      />
    </div>
  );
}
