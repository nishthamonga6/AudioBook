"use client";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Bookmark, Check, List, MessageSquareText, NotebookPen, X } from "lucide-react";
import { api } from "@/lib/api";
import { BLANK, type MarkData } from "@/lib/marks";
import { cleanCast, madeWith, personColor, type FullCast } from "@/lib/player/cast";
import { keepChoices, keptChoices, loadChoices, oldMan, saveChoices, type Choices } from "@/lib/player/choices";
import { keepAsleep, keptAsleep, type Asleep } from "@/lib/player/bedtime";
import { basicNote, chooseProvider, deviceOf, type Device } from "@/lib/player/choose";
import { direct, withScenePauses } from "@/lib/player/direction";
import { spokenText } from "@/lib/player/heat";
import { NarrationEngine, type PlayerState, type Provider } from "@/lib/player/engine";
import { maker } from "@/lib/player/maker";
import { showOnLockScreen } from "@/lib/player/lock-screen";
import { openRecording, removeSaved, savedData, saveProgress } from "@/lib/player/offline";
import { speaker, unlockSpeaker } from "@/lib/player/speaker";
import { studioClip, studioReady, studioSupported, warmStudio } from "@/lib/player/studio";
import { wordAt } from "@/lib/words";
import type { NextPart } from "@/lib/series";
import { clock } from "@/lib/timeline";
import type { ChapterData, ChapterMeta, Score, Segment } from "@/lib/types";
import { Cover } from "./Cover";
import { INK, MarkSheet } from "./MarkSheet";
import { MOOD_COLOR } from "./mood";
import { AiQuestion } from "./AiConsent";
import { SmartPanel } from "./SmartPanel";
import { ModeButtons, ModeScreen, type Mode } from "./Modes";
import { NextBook } from "./NextBook";
import { Player } from "./Player";
import { isCurrent, Recording } from "./Recording";
import { MatureQuestion } from "./Mature";
import { SaveOffline } from "./SaveOffline";
import { TogetherButton } from "./TogetherButton";
import type { Sound } from "./Ambient";
import { useBedtime } from "./useBedtime";
import { useMarks } from "./useMarks";

interface Props {
  bookId: string;
  userId: string;
  email?: string;
  title: string;
  chapters: ChapterMeta[];
  startId: string;
  /** Open at this sentence, as the Notes page asks for. */
  startAt?: { line: number; play: boolean };
  elevenlabs?: boolean;
  /** Outside AI services that could be used, and whether the listener has answered about them. */
  ai?: { companies: string[]; asked: boolean };
  /** Start reading as soon as the chapter is here. */
  play?: boolean;
  /** A free book or a story of their own: friends may listen along. */
  canShare?: boolean;
  /** For a story written here. */
  editHref?: string;
  /** The next part of its series. */
  next?: NextPart | null;
  /** Where the bedtime mode began to fade last time. */
  asleep?: Asleep | null;
  /** The voices of this book, from the account. */
  choices?: Choices;
  /** Reading only what is saved on this device, as the Saved page does. */
  offline?: { onBack: () => void };
}

const EMPTY: PlayerState = { status: "idle", index: 0, fraction: 0, speed: 1, provider: "browser", notice: null };
const noop = () => () => {};

/** The word under the finger or the mouse. */
function wordUnder(x: number, y: number) {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const caret = doc.caretPositionFromPoint?.(x, y);
  const range = caret ? null : doc.caretRangeFromPoint?.(x, y);
  const [node, offset] = caret ? [caret.offsetNode, caret.offset] : [range?.startContainer, range?.startOffset ?? 0];
  return node?.nodeType === Node.TEXT_NODE ? wordAt(node.textContent ?? "", offset) : null;
}

/** Paragraphs of the chapter. Only re-renders when the spoken segment or a mark changes. */
const Page = memo(function Page({ segments, active, tone, picked, marks, onPick }: { segments: Segment[]; active: number; tone: string; picked: number | null; marks: Map<number, MarkData>; onPick: (i: number, word: string | null) => void }) {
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
                  onClick={(e) => { if (!window.getSelection()?.toString()) onPick(i, wordUnder(e.clientX, e.clientY)); }}
                  className={`cursor-pointer rounded-[3px] box-decoration-clone decoration-1 underline-offset-[6px] hover:underline ${i === picked ? "outline-2 outline-offset-2 outline-butter" : ""}`}
                  style={{
                    ...(i === active ? { textDecoration: "underline", textDecorationColor: tone, textDecorationThickness: "2px" } : {}),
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

export function Reader({ bookId, userId, email, title, chapters: initial, startId, startAt, elevenlabs = false, ai, play = false, editHref, canShare = false, next = null, asleep: slept = null, choices, offline }: Props) {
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
  const autoplay = useRef(startAt?.play ?? play);
  const target = useRef(startAt ? { id: startId, line: startAt.line } : null);
  const [picked, setPicked] = useState<number | null>(null);
  const [word, setWord] = useState<string | null>(null);
  const choose = useCallback((i: number, w: string | null) => { setPicked(i); setWord(w); }, []);
  const [skipped, setSkipped] = useState<string[]>([]); // chapters passed over because they are not narrated
  const lastAt = useRef(-1);
  const speed = useRef(1);
  const [account, setAccount] = useState<Choices>(() => choices ?? keptChoices(bookId));
  const cast = account.cast;
  const [mode, setMode] = useState<Mode | null>(null);
  const [smart, setSmart] = useState(false);
  const closeSmart = useCallback(() => setSmart(false), []);
  const [aiAsked, setAiAsked] = useState(ai?.asked ?? true);
  const [sound, setSound] = useState<Sound>("scene");
  const [asleep, setAsleep] = useState(slept);
  const jumpBack = useRef<Asleep | null>(null);
  const accountRef = useRef(account);
  const sample = useRef<HTMLAudioElement | null>(null);
  const [voices, setVoices] = useState<Provider[] | null>(null); // null while checking the device
  const scrolledAt = useRef(0);
  const [device, setDevice] = useState<Device>("computer");
  const handheld = device !== "computer";
  const byHand = useRef<Provider | null>(null); // picked in the menu during this visit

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

  /** Takes over what the account says. True when the people sound different from before. */
  const adopt = useCallback((next: Choices) => {
    const everybody = next.characters.map((c) => c.name);
    const before = madeWith(accountRef.current.cast, everybody);
    accountRef.current = next;
    setAccount(next);
    if (!saved) keepChoices(bookId, next);
    if (madeWith(next.cast, everybody) === before) return false;
    maker.recast(initial.map((c) => c.id), next.cast);
    return true;
  }, [bookId, saved, initial]);

  // What this device can do. Which voices it uses then follows from the account.
  useEffect(() => {
    setDevice(deviceOf(navigator.userAgent, navigator.maxTouchPoints));
    if (saved) return setVoices(["browser"]);
    let live = true;
    keepChoices(bookId, accountRef.current);
    studioSupported().then(async (studio) => {
      // The first computer that opens a book fixes its voices, so that later choices elsewhere never change them.
      if (studio && !accountRef.current.fixed) {
        const man = oldMan();
        const first = await saveChoices(bookId, { first: true, cast: man ? { man } : {} }).catch(() => null);
        if (live && first) adopt(first);
      }
      if (!live) return;
      setVoices([...(elevenlabs ? (["elevenlabs"] as const) : []), ...(studio ? (["studio"] as const) : []), "browser"]);
      if (studio && (accountRef.current.type ?? "studio") === "studio") void warmStudio(true);
    });
    return () => { live = false; };
  }, [elevenlabs, saved, bookId, adopt]);

  const tagOf = useCallback((id: string) => madeWith(accountRef.current.cast, initial.find((c) => c.id === id)?.speakers), [initial]);
  const pick = useCallback((id: string, audio: ChapterData["audio"], list: Provider[]) => chooseProvider({
    recording: !audio ? null : saved || audio.made === tagOf(id) ? "current" : "outdated",
    studio: list.includes("studio"),
    elevenlabs: list.includes("elevenlabs"),
    type: accountRef.current.type,
    byHand: byHand.current,
  }), [saved, tagOf]);
  /** Tells the player that the people sound different now. */
  const useNewVoices = useCallback((e: NarrationEngine) => {
    const next = pick(currentId, data?.audio ?? null, voices ?? ["browser"]);
    if (next === "studio" || next !== e.state.provider) e.setProvider(next); // remakes the lines, and carries on if it was reading
    e.prepare();
  }, [pick, data, voices, currentId]);

  // Another device may have changed the voices while this page was in the background.
  useEffect(() => {
    if (saved) return;
    const look = () => {
      const { status } = engineRef.current?.state ?? EMPTY;
      if (document.visibilityState !== "visible" || status === "playing" || status === "loading") return;
      loadChoices(bookId).then((next) => {
        const switched = Boolean(next.cast.people) !== Boolean(accountRef.current.cast.people);
        const other = adopt(next);
        if (switched) setAttempt((n) => n + 1); // the lines now say who speaks
        else if (other && engineRef.current) useNewVoices(engineRef.current);
      }, () => {});
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [bookId, saved, adopt, useNewVoices]);

  const chooseVoices = useCallback((p: Provider) => {
    const options = (voices?.length ?? 0) + (data?.audio ? 1 : 0);
    if (options > 1) byHand.current = p;
    engine?.setProvider(p);
    // A phone that can only do Basic must not turn the laptop to Basic as well.
    if (p === "recording" || !voices || voices.length < 2) return;
    saveChoices(bookId, { type: p }).then(adopt, (e: Error) => setError(`Your choice is not saved. ${e.message}`));
  }, [engine, voices, data, bookId, adopt]);
  const chooseCast = useCallback(async (raw: Partial<FullCast>) => {
    const change = cleanCast(raw);
    setError("");
    // A tap allows sound only for a moment, so the player for the sample is made here.
    const player = (sample.current ??= new Audio());
    player.pause();
    try {
      if (!adopt(await saveChoices(bookId, { cast: change })) || !engine) return;
    } catch (e) {
      return setError(`The voices did not change. ${(e as Error).message}`);
    }
    if (byHand.current === "recording") byHand.current = null;
    const reading = engine.state.status === "playing" || engine.state.status === "loading";
    useNewVoices(engine);
    const who = (["man", "woman", "otherMan", "otherWoman"] as const).find((k) => change[k]);
    if (reading || !who || !voices?.includes("studio")) return;
    // Not reading: say something in the new voice, so the choice can be heard.
    const other = who.startsWith("other");
    const line: Segment[] = [{ text: other ? "“You really thought I was going to let you walk away from me?”" : "You really thought I was going to let you walk away from me?", pov: who === "man" || who === "otherMan" ? "male" : "female", mood: "neutral", rate: 0.97, pauseAfterMs: 0, paragraph: 0, ...(other ? { other } : {}) }];
    const chosen = accountRef.current.cast;
    studioClip(line[0].text, direct(line, 0, { ...chosen, narrator: "auto" }), true).then((blob) => {
      if (accountRef.current.cast !== chosen || engine.state.status === "playing") return;
      const url = URL.createObjectURL(blob);
      player.src = url;
      player.onended = () => URL.revokeObjectURL(url);
      void player.play().catch(() => {});
    }, () => {});
  }, [engine, voices, bookId, adopt, useNewVoices]);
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
      if (saved || first.ask) return;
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

  const setRecorded = useCallback((id: string, made: string | null) => setChapters((list) => list.map((c) => (c.id === id ? { ...c, recorded: made !== null, made: made ?? undefined, audioOff: made === null } : c))), []);
  const old = !saved && Boolean(data?.audio && data.audio.made !== madeWith(cast, chapter.speakers));
  // A phone's own voice sounds nothing like the cast, so say how to get the real one and watch for it.
  const unable = !saved && !(elevenlabs && account.type === "elevenlabs") && voices !== null && !voices.includes("studio");
  const readable = Boolean(data && !data.blocked && !data.ask);
  const waiting = unable && readable && !data?.audio;
  const watching = waiting || (unable && old);
  const make = data?.audio?.make;
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => {
      const { status } = engineRef.current?.state ?? EMPTY;
      if (document.visibilityState !== "visible" || status === "playing" || status === "loading") return; // never change the voice while it reads
      api<ChapterData>("/api/analyze-chapter", "POST", { chapterId: currentId, quick: true }).then((d) => d.audio && d.audio.make !== make && (setRecorded(currentId, d.audio.made ?? ""), setAttempt((n) => n + 1)), () => {});
    }, 30_000);
    return () => clearInterval(timer);
  }, [watching, make, currentId, setRecorded]);

  // One engine per chapter, plus saving the position while it plays.
  useEffect(() => {
    if (!voices || !data || data.blocked || !data.segments.length) return;
    audio.current ??= speaker();
    const e = new NarrationEngine(
      latest.current.lines,
      {
        studio: (i, urgent) => studioClip(spokenText(latest.current.lines, i), direct(latest.current.lines, i, accountRef.current.cast), urgent),
        elevenlabs: async (i) => {
          const res = await fetch(`/api/synthesize?chapterId=${data.id}&segment=${i}&v=${latest.current.version}`);
          if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The voice service did not answer.");
          return res.blob();
        },
      },
      audio.current,
      { able: voices.includes("studio"), ready: studioReady, warm: () => void warmStudio() },
      data.audio && { audio: data.audio, load: () => openRecording(data.id, data.audio!) },
      { startAt: jumpBack.current?.chapterId === data.id ? jumpBack.current.seconds : data.lastPositionSeconds, speed: speed.current, provider: pick(data.id, data.audio, voices) },
    );
    jumpBack.current = null;
    let stored = Math.round(e.seconds);
    const save = () => {
      const now = Math.round(e.seconds);
      if (now === stored || e.state.status === "ended") return;
      stored = now;
      saveProgress(data.id, { lastPositionSeconds: now }).catch(() => { stored = -1; });
    };
    let last = e.state.status;
    const unsubscribe = e.subscribe(() => {
      speed.current = e.state.speed;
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
    else if (e.state.provider === "studio") void warmStudio(true).then(() => engineRef.current === e && e.prepare());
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
  }, [data, voices, initial, markDone, open, pick]);

  // The bedtime mode: fades, stops, and remembers the place where the fading began.
  const storeAsleep = useCallback((place: Asleep | null) => {
    setAsleep(place);
    keepAsleep(bookId, place);
    // The server's copy is the one other devices see. Without internet this device's copy has to do.
    if (!saved) api(`/api/books/${bookId}`, "PATCH", { asleep: place }).then(() => keepAsleep(bookId, null), () => {});
  }, [bookId, saved]);
  useEffect(() => setAsleep((a) => a ?? keptAsleep(bookId)), [bookId]);
  const bedtime = useBedtime({
    engine,
    place: () => (engineRef.current ? { chapterId: currentId, seconds: Math.round(engineRef.current.seconds) } : null),
    onSleep: (place) => {
      autoplay.current = false;
      engineRef.current?.pause();
      if (place) storeAsleep(place);
      setMode(null);
    },
  });
  const goBack = (place: Asleep) => {
    storeAsleep(null);
    if (chapters.find((c) => c.id === place.chapterId)?.isCompleted) markDone(place.chapterId, false); // it ended while they slept
    if (place.chapterId === currentId && engine) {
      engine.seek(place.seconds);
      return engine.play();
    }
    unlockSpeaker();
    jumpBack.current = place;
    open(place.chapterId, true);
  };
  const answeredAi = (yes: boolean) => {
    setAiAsked(true);
    // The better voices come with the next chapter when this one is already being read.
    if (yes && state.status !== "playing" && state.status !== "loading") setAttempt((n) => n + 1);
  };
  // Questions and problems are shown on the page itself.
  const stuck = Boolean(data?.ask || data?.blocked || (error && !data));
  useEffect(() => { if (stuck) setMode(null); }, [stuck]);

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
  const paragraph = started ? lines[state.index]?.paragraph : undefined;
  useEffect(() => {
    if (paragraph === undefined || Date.now() - scrolledAt.current < 5000) return;
    document.querySelector("[data-active]")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [paragraph, engine]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDrawer(false);
      const el = ev.target as HTMLElement;
      if (!engine || ev.metaKey || ev.ctrlKey || ev.altKey || el.closest("input, select, button, a, textarea, [role=dialog], dialog")) return;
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
  const who = segment?.speaker ? account.characters.findIndex((c) => c.name === segment.speaker) : -1;
  const talking = segment?.speaker ? { name: segment.speaker, color: personColor(Math.max(0, who)) } : null;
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
                    <span className="mt-0.5 block text-xs text-soft">{c.minutes} min{c.recorded && (offline || isCurrent(c, cast) ? " · on all devices" : " · recording outdated")}</span>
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
            Chapter {position + 1} of {chapters.length} · about {chapter.minutes} min{editHref && <> · <Link href={editHref} className="ul tap text-paper">Edit the story</Link></>}
          </p>
          {asleep && chapters.some((c) => c.id === asleep.chapterId) && (
            <section aria-label="Bedtime" className="mb-8 animate-rise rounded-xl bg-panel p-4 text-sm">
              <p>Did you fall asleep? The voice began to fade in {chapters.find((c) => c.id === asleep.chapterId)!.title}, at {clock(asleep.seconds)}.</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                <button onClick={() => goBack(asleep)} className="cta">Go back to where I fell asleep</button>
                <button onClick={() => storeAsleep(null)} className="ul tap min-h-11 text-soft hover:text-paper">No, carry on from here</button>
              </div>
            </section>
          )}
          {readable && <ModeButtons onOpen={setMode} bedtime={bedtime} onSmart={offline ? undefined : () => setSmart(true)}>{canShare && !offline && <TogetherButton bookId={bookId} chapterId={currentId} />}</ModeButtons>}
          {!offline && !aiAsked && ai!.companies.length > 0 && data && !data.ask && !data.needsAi && <AiQuestion companies={ai!.companies} onAnswer={answeredAi} />}
          {!offline && voices && readable && (
            <Recording chapter={chapter} chapters={chapters} canMake={voices.includes("studio")} handheld={handheld} cast={cast} account={email} onChange={setRecorded} />
          )}
          {waiting && (
            <section aria-label="Not recorded yet" className="mb-8 rounded-xl bg-panel p-4 text-sm leading-relaxed">
              <p className="font-medium">{basicNote(device)}</p>
              <p className="mt-1 text-soft">You can play the chapter now, but only with a basic voice. For the voices from your laptop:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-soft">
                <li>On your laptop, log in to VoxBook with <span className="text-paper [overflow-wrap:anywhere]">{email ?? "this same account"}</span></li>
                <li>Open this book there and leave it open until it says Recorded</li>
              </ol>
              {device !== "computer" && <p className="mt-2 text-soft">Can’t hear anybody? Turn off silent mode on the side of your {device} and turn the sound up.</p>}
              <p className="mt-2 text-soft">A different account has its own books, so nothing arrives here from it.</p>
            </section>
          )}
          {unable && old && readable && <p role="status" className="mb-8 rounded-xl bg-panel p-4 text-sm leading-relaxed text-soft">This recording has the voices from before your change. Open the chapter on your laptop to record it again.</p>}
          {!offline && data && readable && chapter.recorded && <SaveOffline key={chapter.id} from={{ userId, bookId, bookTitle: title, meta: chapter }} audio={data.audio} />}
          {error && (
            <p role="alert" className="mb-6 text-sm text-romantic">
              {error} {!data && <button onClick={() => setAttempt((n) => n + 1)} className="ul tap ml-2 text-paper">Try again</button>}
            </p>
          )}
          {skipped.length > 0 && <p role="status" className="mb-6 text-sm text-soft">Skipped, because VoxBook does not narrate {skipped.length > 1 ? "them" : "it"}: {skipped.join(", ")}</p>}
          {notes.error && <p role="alert" className="mb-6 text-sm text-romantic">{notes.error} {!notes.marks && <button onClick={notes.reload} className="ul tap ml-2 text-paper">Try again</button>}</p>}
          {data?.ask ? (
            <MatureQuestion onAllowed={() => setAttempt((n) => n + 1)} />
          ) : data?.needsAi ? (
            <>
              <p role="status" className="mb-4 text-sm leading-relaxed text-soft">VoxBook’s own check stopped at this chapter, because it may mix sexual content with someone under 18. Only an AI can look at it more closely, and it is not read out until then.</p>
              <AiQuestion companies={ai?.companies ?? []} onAnswer={(yes) => { setAiAsked(true); if (yes) setAttempt((n) => n + 1); }} />
            </>
          ) : data?.blocked && data.source === "rules" ? (
            <p role="status" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
              VoxBook could not finish checking this chapter, so it is not read out yet. <button onClick={() => setAttempt((n) => n + 1)} className="ul tap ml-1 text-butter">Check again</button>
            </p>
          ) : data?.blocked ? (
            <div role="status" className="mb-8 rounded-xl bg-panel p-5 text-sm leading-relaxed">
              <p>VoxBook does not narrate this chapter. It seems to mix sexual content with someone under 18.</p>
              {chapters[position + 1] && <button onClick={() => open(chapters[position + 1].id, false)} className="cta mt-4">Go to the next chapter</button>}
            </div>
          ) : data ? (
            <div className="animate-rise">{!offline && <button onClick={() => choose(state.index, null)} className="sr-only focus:not-sr-only focus:mb-4 focus:inline-flex focus:min-h-11 focus:items-center">Look up a word, bookmark or write a note at this sentence</button>}<Page segments={lines} active={started ? state.index : -1} tone={talking?.color ?? tone} picked={picked} marks={marked} onPick={offline ? jump : choose} /></div>
          ) : (
            !error && (
              <div role="status" aria-label="Casting the voices" className="space-y-6">
                <p className="text-sm text-soft">Casting the voices…</p>
                {[100, 94, 97, 60, 0, 98, 92, 45].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-panel" style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }} />)}
              </div>
            )
          )}
          {next && position === chapters.length - 1 && data && <NextBook next={next} ended={state.status === "ended"} />}
        </article>
      </main>

      {picked !== null && lines[picked] && data && !data.blocked && (
        <MarkSheet
          key={`${currentId}:${picked}`}
          chapterId={currentId}
          line={picked}
          word={word}
          onHush={() => engine?.pause()}
          onStep={(step) => (lines[picked + step] ? () => choose(picked + step, null) : undefined)}
          quote={lines[picked].text}
          state={marked.get(picked) ?? BLANK}
          onPlay={engine ? () => jump(picked) : undefined}
          onChange={({ bookmarked, color, note }) => notes.save({ chapterId: currentId, chapterNumber: chapter.chapterNumber, chapterTitle: chapter.title, line: picked, quote: lines[picked].text, bookmarked, color, note })}
          onClose={closeSheet}
        />
      )}
      {mode && (
        <ModeScreen
          mode={mode} onClose={() => setMode(null)} engine={engine} state={state} book={title} chapter={chapter.title}
          segment={segment} tone={tone} speaker={talking} sound={sound !== "off"} onSound={(on) => setSound(on ? "scene" : "off")} bedtime={bedtime}
        />
      )}
      {smart && (
        <SmartPanel
          bookId={bookId} finished={done} playing={state.status === "playing" || state.status === "loading"} onToggle={engine ? () => engine.toggle() : undefined}
          colorOf={(name) => personColor(Math.max(0, account.characters.findIndex((c) => c.name === name)))} onConsent={() => setAiAsked(true)} onClose={closeSmart}
        />
      )}
      <Player
        handheld={handheld}
        engine={engine}
        state={state}
        segment={segment}
        tone={tone}
        score={score[state.index] ?? "neutral"}
        sound={sound}
        onSound={setSound}
        dim={bedtime.dim.volume}
        voices={[...(data?.audio ? (["recording"] as const) : []), ...(voices ?? [])]}
        cast={cast}
        fixed={saved}
        castHref={offline ? undefined : `/library/${bookId}/cast`}
        speaker={talking}
        note={waiting && started && state.provider === "browser" ? basicNote(device) : null}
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
