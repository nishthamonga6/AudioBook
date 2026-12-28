"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Pause, Play, X } from "lucide-react";
import { api } from "@/lib/api";
import { MAX_QUESTION, type SmartAnswer, type SmartInfo } from "@/lib/smart";
import { AiQuestion } from "./AiConsent";
import { CharacterMap } from "./CharacterMap";

const TABS = [["recap", "Previously on…"], ["ask", "Ask the book"], ["map", "Characters"]] as const;
type Tab = (typeof TABS)[number][0];
type Problem = { text: string; code?: string };
const Waiting = ({ children }: { children: string }) => (
  <div role="status">
    <p className="text-sm text-soft">{children}</p>
    {[96, 88, 60].map((w) => <div key={w} className="mt-3 h-3 animate-pulse rounded bg-line" style={{ width: `${w}%` }} />)}
  </div>
);

interface Props {
  bookId: string;
  colorOf: (name: string) => string;
  playing: boolean;
  onToggle?: () => void;
  /** How many chapters are finished: the answers change with it. */
  finished: number;
  onConsent: (yes: boolean) => void;
  onClose: () => void;
}

/** Recap, questions and characters, from the finished chapters only. The book plays on underneath. */
export function SmartPanel({ bookId, colorOf, playing, onToggle, finished, onConsent, onClose }: Props) {
  const box = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<Tab>("recap");
  const [info, setInfo] = useState<SmartInfo | null>(null);
  const [failed, setFailed] = useState("");
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [answers, setAnswers] = useState<Partial<Record<Tab, SmartAnswer>>>({});
  const [problems, setProblems] = useState<Partial<Record<Tab, Problem>>>({});
  const [busy, setBusy] = useState<Tab | null>(null);
  const url = `/api/books/${bookId}/smart`;

  const load = useCallback(() => {
    setFailed("");
    api<SmartInfo>(url, "GET").then(setInfo, (e: Error) => setFailed(e.message));
  }, [url]);
  useEffect(() => {
    setAnswers({});
    load();
  }, [load, finished]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  async function ask(which: Tab) {
    setBusy(which);
    setProblems((p) => ({ ...p, [which]: undefined }));
    if (which === "ask") setAsked(question.trim());
    try {
      const answer = await api<SmartAnswer>(url, "POST", which === "ask" ? { kind: "ask", question } : { kind: which === "map" ? "relations" : "recap" });
      setAnswers((a) => ({ ...a, [which]: answer }));
    } catch (e) {
      const { message, code } = e as Error & { code?: string };
      setAnswers((a) => ({ ...a, [which]: undefined }));
      if (code === "ask_first") load(); // taken back on another device
      else setProblems((p) => ({ ...p, [which]: { text: message, code } }));
    }
    setBusy(null);
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask("ask");
  };
  const problem = problems[tab];
  const answer = answers[tab];
  const map = answers.map?.map ?? info?.map;
  const useAi = Boolean(info?.company && info.allowed);

  return (
    <section
      ref={box} tabIndex={-1} role="dialog" aria-label="Recap, questions and characters"
      className="fixed inset-x-0 bottom-0 z-30 flex h-[85dvh] flex-col rounded-t-2xl bg-panel shadow-2xl shadow-black/70 ring-1 ring-line outline-none sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[min(44rem,calc(100dvh-2rem))] sm:w-[25rem] sm:rounded-2xl"
    >
      <div className="flex items-center gap-1 px-5 pt-3">
        <h2 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">The story so far</h2>
        {onToggle && <button onClick={onToggle} aria-label={playing ? "Pause the book" : "Play the book"} className="grid size-11 place-items-center text-soft hover:text-paper">{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>}
        <button onClick={onClose} aria-label="Close" className="-mr-3 grid size-11 place-items-center text-soft hover:text-paper"><X size={18} /></button>
      </div>
      <div role="group" aria-label="What to show" className="flex gap-x-5 overflow-x-auto border-b border-line px-5 text-sm">
        {TABS.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className="group min-h-11 shrink-0 text-soft hover:text-paper aria-pressed:text-paper"><span className="ul" aria-pressed={tab === id}>{name}</span></button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
        {failed ? <p role="alert" className="text-sm text-romantic">{failed} <button onClick={load} className="ul tap ml-2 text-paper">Try again</button></p>
          : !info ? <Waiting>Looking at the chapters you finished…</Waiting>
          : !info.chapters ? (
            <div>
              <p className="font-display font-semibold">Nothing to look back on yet</p>
              <p className="mt-2 text-sm leading-relaxed text-soft">{info.skipped ? "The chapters you finished are ones VoxBook may not use here." : "Finish a chapter and come back. Only finished chapters are used, so nothing is ever given away."}</p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-xs text-soft">From the {info.chapters === 1 ? "chapter" : `${info.chapters} chapters`} you finished, nothing later.</p>
              {tab === "map" && map && (map.people.length ? <CharacterMap key={map === info.map ? "own" : "ai"} map={map} colorOf={colorOf} /> : <p className="text-sm leading-relaxed text-soft">Nobody has been named next to what they say yet.</p>)}
              {tab === "ask" && useAi && (
                <form onSubmit={submit}>
                  <label className="block text-sm text-soft">Your question
                    <input value={question} onChange={(e) => setQuestion(e.target.value)} required maxLength={MAX_QUESTION} enterKeyHint="send" placeholder="Who was the man at the door?" className="field mt-1 min-h-11 text-base text-paper" />
                  </label>
                  <button disabled={busy !== null} className="cta mt-4">Ask</button>
                </form>
              )}
              <div aria-live="polite" className={tab === "recap" ? "" : "mt-6"}>
                {!info.company ? (tab !== "map" && <p className="text-sm leading-relaxed text-soft">No AI key is set up, so this part does not work yet. The book plays as always.</p>)
                  : !info.allowed ? <AiQuestion companies={[info.company]} onAnswer={(yes) => { onConsent(yes); setInfo({ ...info, allowed: yes }); if (!yes) onClose(); }} />
                  : busy === tab ? <Waiting>{tab === "ask" ? "Looking through the chapters…" : tab === "map" ? "Working out who is who…" : "Remembering what happened…"}</Waiting>
                  : problem ? <p role="alert" className="text-sm leading-relaxed text-romantic">{problem.text} {problem.code !== "refused" && problem.code !== "limit" && <button onClick={() => ask(tab)} className="ul tap ml-2 text-paper">Try again</button>}</p>
                  : tab === "map" ? (!answer && map!.people.length > 1 && <button disabled={busy !== null} onClick={() => ask("map")} className="cta">Explain who is who</button>)
                  : answer?.text ? <>{tab === "ask" && <p className="mb-2 text-sm text-soft">{asked}</p>}<p className="whitespace-pre-line font-read text-lg leading-relaxed">{answer.text}</p></>
                  : tab === "recap" && <button disabled={busy !== null} onClick={() => ask("recap")} className="cta">Tell me what happened</button>}
              </div>
              {info.company && info.allowed && <p className="mt-8 text-xs leading-relaxed text-soft">Answers are written by {info.company} and can be wrong.</p>}
            </>
          )}
      </div>
    </section>
  );
}
