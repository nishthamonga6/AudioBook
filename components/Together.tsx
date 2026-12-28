"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Copy, LoaderCircle, Pause, Play, RotateCcw, RotateCw, Users } from "lucide-react";
import { api } from "@/lib/api";
import { personColor, type FullCast } from "@/lib/player/cast";
import { keptType } from "@/lib/player/choices";
import { chooseProvider } from "@/lib/player/choose";
import { direct, withScenePauses } from "@/lib/player/direction";
import { NarrationEngine, type PlayerState } from "@/lib/player/engine";
import { spokenText } from "@/lib/player/heat";
import { showOnLockScreen } from "@/lib/player/lock-screen";
import { saveProgress } from "@/lib/player/offline";
import { loadRecording } from "@/lib/player/recording";
import { speaker, unlockSpeaker } from "@/lib/player/speaker";
import { studioClip, studioReady, studioSupported, warmStudio } from "@/lib/player/studio";
import { AWAY_MS, BEAT_MS, EMOJI, follow, type Emoji, type RoomState } from "@/lib/together";
import type { ChapterData, Segment } from "@/lib/types";
import { Cover } from "./Cover";
import { MatureQuestion } from "./Mature";
import { MOOD_COLOR } from "./mood";

interface Props {
  code: string;
  host: boolean;
  hostName: string;
  /** Only for the host. */
  bookId?: string;
  title: string;
  author?: string;
  chapters: { id: string; title: string }[];
  startId: string;
  cast: FullCast;
  characters: string[];
}
const EMPTY: PlayerState = { status: "idle", index: 0, fraction: 0, speed: 1, provider: "browser", notice: null };
const noop = () => () => {};
type Failure = Error & { code?: string };

export function Together({ code, host, hostName, bookId, title, author, chapters, startId, cast, characters }: Props) {
  const url = `/api/rooms/${code}`;
  const [joined, setJoined] = useState(false);
  const [closed, setClosed] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [offline, setOffline] = useState(false);
  const [chapterId, setChapterId] = useState(startId);
  const [data, setData] = useState<ChapterData | null>(null);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [studio, setStudio] = useState<boolean | null>(null);
  const [engine, setEngine] = useState<NarrationEngine | null>(null);
  const [mine, setMine] = useState(true); // false while a guest has paused for themselves
  const [flying, setFlying] = useState<{ id: string; emoji: string; name: string; left: number }[]>([]);
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");
  const cover = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string> | null>(null);
  const jumped = useRef(0);
  const play = useRef(false); // the host goes on by itself into the next chapter
  const stateRef = useRef<{ room: RoomState | null; got: number }>({ room: null, got: 0 });
  const lines = useMemo<Segment[]>(() => (data ? withScenePauses(data.segments) : []), [data]);
  const state = useSyncExternalStore(engine?.subscribe ?? noop, engine?.getState ?? (() => EMPTY), () => EMPTY);
  const active = state.status === "playing" || state.status === "loading";
  const at = chapters.findIndex((c) => c.id === chapterId);

  useEffect(() => {
    setLink(location.href);
    void studioSupported().then((can) => { setStudio(can); if (can) void warmStudio(true); });
  }, []);

  const take = useCallback((next: RoomState) => {
    stateRef.current = { room: next, got: Date.now() };
    setRoom(next);
    setOffline(false);
    if (!host) setChapterId(next.position.chapterId);
    // What was sent before somebody came in is not shown again.
    const fresh = seen.current ? next.reactions.filter((r) => !seen.current!.has(r.id)) : [];
    seen.current = new Set(next.reactions.map((r) => r.id));
    if (!fresh.length) return;
    setFlying((list) => [...list, ...fresh.map((r) => ({ ...r, left: 8 + Math.random() * 74 }))].slice(-12));
    setTimeout(() => setFlying((list) => list.filter((f) => !fresh.some((r) => r.id === f.id))), 3200);
  }, [host]);
  const failed = useCallback((e: Failure) => {
    if (e.code === "closed") {
      setClosed(true);
      setJoined(false);
    } else if (e.code === "full") {
      setProblem(e.message);
      setJoined(false);
    } else setOffline(true);
  }, []);

  // The heartbeat: the host says where they are, everybody else asks.
  const beat = useRef<() => Promise<void>>(async () => {});
  beat.current = async () => {
    const position = { chapterId, line: engine ? state.index : 0, fraction: engine ? Math.min(1, state.fraction) : 0, playing: active };
    await (host ? api<RoomState>(url, "POST", { position }) : api<RoomState>(url, "GET")).then(take, failed);
  };
  useEffect(() => {
    if (!joined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      await beat.current();
      if (live) timer = setTimeout(run, BEAT_MS);
    };
    void run();
    const leave = () => void fetch(url, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: '{"leave":true}' }).catch(() => {});
    window.addEventListener("pagehide", leave);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [joined, url]);
  // What the host does is sent at once, not with the next beat.
  useEffect(() => { if (joined && host) void beat.current(); }, [joined, host, active, chapterId]);

  // The chapter. The host's page prepares it, so guests may have to wait a moment.
  useEffect(() => {
    if (!joined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    setData(null);
    setProblem("");
    const load = async () => {
      try {
        const own = host ? await api<ChapterData>("/api/analyze-chapter", "POST", { chapterId, quick: true }) : null;
        const next = own && (own.ask || own.blocked) ? own : await api<ChapterData>(`${url}/chapter?id=${chapterId}`, "GET");
        if (live) setData(next);
      } catch (e) {
        if (!live) return;
        const { code: why, message } = e as Failure;
        if (why === "closed") failed(e as Failure);
        else if (why === "wait") timer = setTimeout(load, BEAT_MS);
        else setProblem(message);
      }
    };
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [joined, host, chapterId, attempt, url, failed]);

  const go = useCallback((step: number) => {
    const next = chapters[at + step];
    if (!next) return;
    play.current = true;
    setChapterId(next.id);
  }, [chapters, at]);
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    if (!data || data.blocked || data.ask || !lines.length || studio === null) return;
    const audio = data.audio;
    const e = new NarrationEngine(
      lines,
      { studio: (i, urgent) => studioClip(spokenText(lines, i), direct(lines, i, cast), urgent), elevenlabs: async () => { throw new Error("Not used here."); } },
      speaker(),
      { able: studio, ready: studioReady, warm: () => void warmStudio() },
      audio && { audio, load: () => loadRecording(data.id, audio, undefined, `${url}/audio?chapter=${data.id}&`) },
      { startAt: 0, speed: 1, provider: chooseProvider({ recording: audio ? "current" : null, studio, elevenlabs: false, type: keptType(), byHand: null }) },
    );
    let stored = 0;
    const save = () => {
      if (!host || Math.abs(e.seconds - stored) < 1 || e.state.status === "ended") return;
      stored = e.seconds;
      void saveProgress(data.id, { lastPositionSeconds: Math.round(stored) }).catch(() => {});
    };
    const timer = setInterval(save, 8000);
    e.onEnded = () => {
      if (!host) return; // guests wait for the host
      void saveProgress(data.id, { isCompleted: true, lastPositionSeconds: 0 }).catch(() => {});
      goRef.current(1);
    };
    // The host comes back to the place where the room is.
    const { position } = stateRef.current.room ?? {};
    if (host && position?.chapterId === data.id && position.line > 0 && position.line < lines.length) e.jumpTo(position.line);
    setEngine(e);
    if (play.current) e.play();
    play.current = false;
    return () => {
      clearInterval(timer);
      save();
      e.destroy();
      setEngine(null);
    };
  }, [data, lines, studio, cast, url, host]);
  useEffect(() => (engine ? showOnLockScreen(engine, { title: chapters[at]?.title ?? title, book: title, cover: cover.current }, { previous: null, next: null }) : undefined), [engine, chapters, at, title]);

  // Guests follow the host.
  useEffect(() => {
    if (host || !engine || !room || !mine || room.position.chapterId !== data?.id) return;
    const { timeline } = engine;
    const { line, fraction, playing } = room.position;
    const now = engine.state.status;
    const { play: should, seek } = follow(
      { seconds: engine.seconds, playing: now === "playing" || now === "loading" },
      { seconds: (timeline.starts[line] ?? 0) + (timeline.speech[line] ?? 0) * fraction, playing, age: room.age + Date.now() - stateRef.current.got },
      engine.state.provider === "recording" ? 3 : 7, // other voices need longer or shorter for the same line
    );
    // Every jump starts the loading again, so a slow phone gets time to finish one.
    if (should && now === "loading" && Date.now() - jumped.current < 6000) return;
    if (seek !== null) jumped.current = Date.now();
    if (seek !== null && !(now === "ended" && seek >= timeline.total - 1)) engine.seek(seek);
    if (should && now !== "playing" && now !== "loading" && !(now === "ended" && (seek ?? 0) >= timeline.total - 1)) engine.play();
    else if (!should && (now === "playing" || now === "loading")) engine.pause();
  }, [host, engine, room, mine, data]);

  function join() {
    unlockSpeaker(); // a phone only allows sound that begins with a tap
    setProblem("");
    setJoined(true);
  }
  const react = (emoji: Emoji) => void api<RoomState>(url, "POST", { emoji }).then(take, (e: Failure) => (e.code === "closed" ? failed(e) : setProblem(e.message)));
  async function share() {
    try {
      if (navigator.maxTouchPoints > 1 && navigator.share) return await navigator.share({ title: `Listen to ${title} with me`, url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {} // closed without choosing, or not allowed: the link stands next to the button
  }
  async function end() {
    try {
      await api(url, "DELETE");
      setClosed(true);
      setJoined(false);
    } catch (e) {
      setProblem((e as Error).message);
    }
  }

  if (closed) {
    return (
      <main className="mx-auto max-w-3xl px-5 pt-10 sm:px-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight">This room is closed</h1>
        <p className="mt-2 text-sm text-soft">{host ? "The link does not work any more." : "Thanks for listening. Your friend can send you a new link."}</p>
        <Link href={bookId ? `/library/${bookId}` : "/library"} className="cta mt-6">{bookId ? "Back to the book" : "To your library"}</Link>
      </main>
    );
  }
  if (!joined) {
    return (
      <main className="mx-auto grid max-w-3xl animate-rise items-center gap-8 px-5 py-10 sm:grid-cols-[11rem_1fr] sm:px-8">
        <Cover title={title} className="w-40 shadow-xl shadow-black/40 sm:w-44" />
        <div>
          <p className="text-sm text-soft">{host ? "Your listening room" : `${hostName} invites you to listen together`}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">{title}</h1>
          {author && <p className="mt-1 text-sm text-soft">{author}</p>}
          <p className="mt-4 text-sm leading-relaxed text-soft">{host ? "You play, pause and skip for everybody. Only people with your link can come in." : `${hostName} plays, pauses and skips for everybody. The others can see your name.`}</p>
          <button onClick={join} className="cta mt-6"><Play size={14} fill="currentColor" /> {host ? "Open the room" : "Join and listen"}</button>
          {problem && <p role="alert" className="mt-4 text-sm text-romantic">{problem}</p>}
        </div>
      </main>
    );
  }

  const segment = lines[state.index];
  const tone = MOOD_COLOR[segment?.mood ?? "neutral"];
  const who = segment?.speaker;
  const away = !host && room && room.age > AWAY_MS;
  const icon = "relative grid size-12 place-items-center text-soft hover:text-paper disabled:opacity-35";
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-5rem)] max-w-3xl flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-8">
      <div className="flex items-center gap-4">
        <div ref={cover} className="w-12 shrink-0"><Cover title={title} /></div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display font-semibold">{title}</h1>
          <p className="truncate text-sm text-soft">{chapters[at]?.title}</p>
        </div>
        {host && <button onClick={end} className="ul tap text-sm text-soft hover:text-romantic">Close room</button>}
        {!host && <Link href="/library" className="ul tap text-sm text-soft hover:text-paper">Leave</Link>}
      </div>
      {host && (
        <div className="mt-5 rounded-xl bg-panel p-4">
          <label className="block text-xs text-soft">Send this link to your friends
            <span className="mt-1 flex items-center gap-4">
              <input readOnly value={link} onFocus={(e) => e.target.select()} className="field min-h-11 min-w-0 flex-1 text-sm text-paper" />
              <button type="button" onClick={share} className="cta shrink-0"><Copy size={15} /> {copied ? "Copied" : "Share"}</button>
            </span>
          </label>
        </div>
      )}
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"><Users size={16} className="text-soft" />
        {room?.people.map((p, i) => <span key={i} style={{ color: personColor(i) }}>{p.name}{p.me ? " (you)" : ""}{p.host && <span className="text-soft"> hosts</span>}</span>)}
        {host && room?.people.length === 1 && <span className="text-soft">Nobody else is here yet</span>}
      </p>
      {offline && <p role="status" className="mt-3 text-sm text-butter">No connection right now. Trying again…</p>}
      {away && !offline && <p role="status" className="mt-3 text-sm text-butter">{hostName} is away, so the book waits.</p>}
      {problem && <p role="alert" className="mt-3 text-sm text-romantic">{problem} {!data && <button onClick={() => setAttempt((n) => n + 1)} className="ul tap ml-2 text-paper">Try again</button>}</p>}

      <div className="relative grid min-h-64 flex-1 place-items-center py-8">
        {data?.ask ? <div className="w-full"><MatureQuestion onAllowed={() => setAttempt((n) => n + 1)} /></div>
          : data?.blocked ? <p role="status" className="text-sm text-soft">VoxBook does not narrate this chapter. {host ? "Go on with the next one." : `${hostName} can go on with the next one.`}</p>
          : !segment ? (!problem && <p role="status" className="text-sm text-soft">Opening the chapter…</p>)
          : (
            <div className="w-full text-center font-read">
              <p className="mb-3 min-h-6 font-sans text-sm font-semibold" style={{ color: who ? personColor(Math.max(0, characters.indexOf(who))) : undefined }}>{who}</p>
              <p className="line-clamp-2 text-base leading-snug text-soft/60">{lines[state.index - 1]?.text}</p>
              <p key={`${chapterId}${state.index}`} data-together className="my-4 max-h-[40dvh] animate-rise overflow-y-auto text-balance text-2xl leading-snug sm:text-3xl" style={{ textDecorationColor: tone }}>{segment.text}</p>
              <p className="line-clamp-2 text-base leading-snug text-soft/60">{lines[state.index + 1]?.text}</p>
            </div>
          )}
        <div aria-live="polite" className="pointer-events-none absolute inset-0 overflow-hidden">
          {flying.map((f) => <span key={f.id} data-reaction className="absolute bottom-0 animate-float text-center" style={{ left: `${f.left}%` }}><span className="block text-3xl">{f.emoji}</span><span className="text-xs text-soft">{f.name}</span></span>)}
        </div>
      </div>
      {!host && state.status === "loading" && <p role="status" className="mb-3 text-center text-sm text-soft">Getting the voice ready…</p>}
      {state.notice && <p role="status" className="mb-3 text-center text-sm text-soft">{state.notice}</p>}
      <div role="group" aria-label="Send a reaction" className="flex justify-center gap-0.5 sm:gap-2">
        {EMOJI.map((e) => <button key={e} onClick={() => react(e)} aria-label={`Send ${e}`} className="grid size-12 place-items-center rounded-full text-2xl transition-transform hover:scale-125 active:scale-90">{e}</button>)}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2 border-t border-line pt-4">
        {host ? (
          <>
            <button disabled={at <= 0} onClick={() => go(-1)} aria-label="Previous chapter" className={icon}><ChevronLeft size={22} /></button>
            <button disabled={!engine} onClick={() => engine?.skip(-15)} aria-label="Back 15 seconds" className={icon}><RotateCcw size={27} strokeWidth={1.5} /><span className="absolute text-[9px] font-bold">15</span></button>
            <button disabled={!engine} onClick={() => engine?.toggle()} aria-label={active ? "Pause for everybody" : "Play for everybody"} className="mx-1 grid size-14 place-items-center rounded-full bg-paper text-ink transition-transform hover:scale-105 disabled:opacity-40">
              {state.status === "loading" ? <LoaderCircle size={22} className="animate-spin" /> : active ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="translate-x-px" />}
            </button>
            <button disabled={!engine} onClick={() => engine?.skip(15)} aria-label="Forward 15 seconds" className={icon}><RotateCw size={27} strokeWidth={1.5} /><span className="absolute text-[9px] font-bold">15</span></button>
            <button disabled={at >= chapters.length - 1} onClick={() => go(1)} aria-label="Next chapter" className={icon}><ChevronRight size={22} /></button>
          </>
        ) : (
          <button
            onClick={() => { unlockSpeaker(); if (mine) engine?.pause(); setMine(!mine); }}
            className={mine ? "group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper" : "cta"}
          >
            {mine ? <><Pause size={15} fill="currentColor" /><span className="ul">Pause just for me</span></> : <><Play size={15} fill="currentColor" /> Catch up with {hostName}</>}
          </button>
        )}
      </div>
    </main>
  );
}
