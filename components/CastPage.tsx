"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Play, Square } from "lucide-react";
import { OTHER_MEN, personColor, ROLES, roleOptions, voiceName, WOMEN, type FullCast } from "@/lib/player/cast";
import { keepChoices, saveChoices, type Choices } from "@/lib/player/choices";
import { direct } from "@/lib/player/direction";
import { studioClip, studioSupported, warmIfUseful } from "@/lib/player/studio";
import type { Segment } from "@/lib/types";

const SAMPLE = "“You really thought I was going to let you walk away from me?”";
const picker = "min-h-11 min-w-0 max-w-44 truncate bg-transparent text-right text-sm *:bg-raised";

/** Who reads this book: the narrator, the leads, and every character with a name. */
export function CastPage({ bookId, title, choices: initial, looked }: { bookId: string; title: string; choices: Choices; looked: boolean }) {
  const router = useRouter();
  const [choices, setChoices] = useState(initial);
  const [found, setFound] = useState(looked);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [canPlay, setCanPlay] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const wanted = useRef<string | null>(null);
  const { cast, characters } = choices;
  const on = Boolean(cast.people);

  useEffect(() => {
    void studioSupported().then((can) => { setCanPlay(can); if (can) void warmIfUseful(); });
    return () => { wanted.current = null; player.current?.pause(); };
  }, []);

  async function save(change: Parameters<typeof saveChoices>[1]) {
    setBusy(true);
    setNote(null);
    try {
      const next = await saveChoices(bookId, change);
      setChoices(next);
      if (change.full) setFound(true);
      keepChoices(bookId, next);
      setNote({ text: "Saved for all your devices." });
      router.refresh(); // the book itself must not come back with the old voices
    } catch (e) {
      setNote({ text: `Not saved. ${(e as Error).message}`, bad: true });
    }
    setBusy(false);
  }

  function hear(key: string, line: Partial<Segment>) {
    const audio = (player.current ??= new Audio());
    audio.pause();
    if (playing === key) return stop();
    wanted.current = key;
    setPlaying(key);
    setNote(null);
    const lines: Segment[] = [{ text: SAMPLE, pov: "narrator", mood: "neutral", rate: 0.97, pauseAfterMs: 0, paragraph: 0, ...line }];
    studioClip(lines[0].text, direct(lines, 0, line.speaker ? cast : { ...cast, narrator: "auto" }), true).then(async (blob) => {
      if (wanted.current !== key) return;
      const url = URL.createObjectURL(blob);
      audio.src = url;
      audio.onended = () => { URL.revokeObjectURL(url); stop(); };
      await audio.play();
    }).catch((e: Error) => {
      if (wanted.current !== key) return;
      stop();
      setNote({ text: `That voice did not play. ${e.message}`, bad: true });
    });
  }
  const stop = () => { wanted.current = null; setPlaying(null); };
  const hearButton = (key: string, name: string, line: Partial<Segment>) => canPlay && (
    <button onClick={() => hear(key, line)} aria-label={playing === key ? `Stop ${name}` : `Hear ${name}`} className="grid size-11 shrink-0 place-items-center text-soft hover:text-paper">
      {playing === key ? <Square size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
    </button>
  );

  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-2 sm:px-8">
      <Link href={`/library/${bookId}`} className="group inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper"><ArrowLeft size={15} /><span className="ul">Back to the book</span></Link>
      <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">Cast</h1>
      <p className="mt-1 text-sm text-soft">{title}</p>

      <div className="mt-6 rounded-xl bg-panel p-5 text-sm">
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => save({ full: e.target.checked })} className="size-5 shrink-0 accent-butter" />
          Give every character a voice of their own
        </label>
        <p className="mt-2 leading-relaxed text-soft">Characters speak their own lines and the narrator reads the rest. When the book does not make clear who is talking, the narrator reads that too. Chapters recorded with other voices are made again on your computer.</p>
      </div>
      <p role={note?.bad ? "alert" : "status"} className={`mt-3 min-h-5 text-sm ${note?.bad ? "text-romantic" : "text-soft"}`}>{busy ? (found ? "Saving…" : "Looking for everybody who speaks…") : note?.text}</p>

      <h2 className="mt-5 font-display text-lg font-semibold">Narrator and leads</h2>
      <ul className="mt-2 divide-y divide-line">
        <li className="flex items-center justify-between gap-3 py-1 text-sm">
          <label htmlFor="narrator">Narrator</label>
          <select id="narrator" value={cast.narrator} disabled={busy} onChange={(e) => save({ cast: { narrator: e.target.value as FullCast["narrator"] } })} className={picker}>
            <option value="auto">Follows the storyteller</option><option value="female">Always a woman</option><option value="male">Always a man</option>
          </select>
        </li>
        {ROLES.map(({ role, name, pov, other }) => (
          <li key={role} className="flex items-center justify-between gap-3 py-1 text-sm">
            <label htmlFor={role} className="min-w-0 flex-1">{name}</label>
            <select id={role} value={cast[role]} disabled={busy} onChange={(e) => save({ cast: { [role]: e.target.value } })} className={picker}>
              {roleOptions(cast, role).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
            </select>
            {hearButton(role, name, { pov, ...(other ? { other } : { text: SAMPLE.slice(1, -1) }) })}
          </li>
        ))}
      </ul>

      <h2 className="mt-9 font-display text-lg font-semibold">Characters</h2>
      {!on ? (
        <p className="mt-2 text-sm leading-relaxed text-soft">Switch on the box above and everybody who speaks in this book shows up here.</p>
      ) : !characters.length ? (
        <p className="mt-2 text-sm leading-relaxed text-soft">Nobody in this book is named next to what they say, so the narrator and the leads read all of it.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {characters.map((p, i) => (
            <li key={p.name} className="flex items-center gap-3 py-1.5 text-sm">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: personColor(i) }} />
              <label htmlFor={`person-${i}`} className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block text-xs text-soft">named with {p.lines} {p.lines === 1 ? "line" : "lines"}</span>
              </label>
              <select id={`person-${i}`} value={p.voice} disabled={busy} onChange={(e) => save({ person: { name: p.name, voice: e.target.value } })} className={picker}>
                <optgroup label="Women">{Object.entries(WOMEN).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</optgroup>
                <optgroup label="Men">{Object.entries(OTHER_MEN).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</optgroup>
              </select>
              {hearButton(p.name, `${p.name}, read by ${voiceName(p.voice)}`, { speaker: p.name, pov: p.voice[1] === "m" ? "male" : "female" })}
            </li>
          ))}
        </ul>
      )}
      {on && characters.length > 0 && <Link href={`/library/${bookId}?play=1`} className="cta mt-8"><Play size={14} fill="currentColor" /> Listen</Link>}
      {!canPlay && <p className="mt-6 text-xs leading-relaxed text-soft">Samples and the voices themselves are made on a computer. Your choices count on this device too, once the chapters are recorded.</p>}
    </main>
  );
}
