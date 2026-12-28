"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { keepDraft, keptDraft } from "@/lib/drafts";
import { MAX_STORY_CHARS, MAX_STORY_TITLE, parseStory, storySize } from "@/lib/story";
import { minutesFor } from "@/lib/timeline";
import { Cover } from "./Cover";

interface Story {
  id: string;
  title: string;
  text: string;
  ownWork: boolean;
}

/** A page to type or paste a story, and to change it later. */
export function StoryEditor({ story }: { story?: Story }) {
  const router = useRouter();
  const draftId = story?.id ?? "new";
  const [title, setTitle] = useState(story?.title ?? "");
  const [text, setText] = useState(story?.text ?? "");
  const [ownWork, setOwnWork] = useState(story?.ownWork ?? false);
  const [restored, setRestored] = useState(false);
  const [touched, setTouched] = useState(false);
  const [kept, setKept] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const later = useDeferredValue(text);
  const chapters = useMemo(() => parseStory(later), [later]);
  const words = storySize(chapters);

  useEffect(() => {
    const draft = keptDraft(draftId);
    if (!draft || (draft.title === (story?.title ?? "") && draft.text === (story?.text ?? ""))) return;
    setTitle(draft.title);
    setText(draft.text);
    setOwnWork(draft.ownWork);
    setRestored(true);
  }, [draftId, story]);
  useEffect(() => {
    if (!touched) return;
    const timer = setTimeout(() => setKept(keepDraft(draftId, title || text ? { title, text, ownWork } : null)), 500);
    return () => clearTimeout(timer);
  }, [touched, draftId, title, text, ownWork]);
  function discard() {
    keepDraft(draftId, null);
    setTitle(story?.title ?? "");
    setText(story?.text ?? "");
    setOwnWork(story?.ownWork ?? false);
    setRestored(false);
    setTouched(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setTouched(false); // or the draft would be written again
    try {
      const { id } = await api<{ id: string }>(story ? `/api/stories/${story.id}` : "/api/stories", story ? "PUT" : "POST", { title, text, ownWork });
      keepDraft(draftId, null);
      router.push(`/library/${id}${story ? "" : "/cast"}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setTouched(true);
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-4xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
      {story && <Link href={`/library/${story.id}`} className="group mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-soft hover:text-paper"><ArrowLeft size={15} /><span className="ul">Back to the story</span></Link>}
      <h1 className="font-display text-2xl font-semibold tracking-tight">{story ? "Edit your story" : "Write a story"}</h1>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-soft">Type it or paste it, give everybody a voice, and listen. Only you can see it.</p>
      {restored && <p role="status" className="mt-5 rounded-xl bg-panel p-4 text-sm">Your unsaved text is back. <button type="button" onClick={discard} className="ul tap ml-2 text-butter">{story ? "Use the saved version" : "Start empty"}</button></p>}
      <form onSubmit={submit} className="mt-6 grid gap-8 sm:grid-cols-[1fr_9rem]" onChange={() => setTouched(true)}>
        <div className="min-w-0">
          <label className="block text-sm text-soft">Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={MAX_STORY_TITLE} className="field min-h-11 font-display text-xl text-paper" />
          </label>
          <label className="mt-6 block text-sm text-soft">Your story
            <textarea
              value={text} onChange={(e) => setText(e.target.value)} required maxLength={MAX_STORY_CHARS} rows={16} aria-describedby="story-help"
              placeholder={"# The station\n\nThe last train had already left.\n\n“Where were you?” asked Nora."}
              className="mt-2 block min-h-80 w-full resize-y rounded-xl bg-panel p-4 font-read text-lg leading-relaxed text-paper outline-none ring-1 ring-line placeholder:text-[#777a84] focus:ring-2 focus:ring-butter"
            />
          </label>
          <p aria-live="polite" className="mt-3 text-xs tabular-nums text-soft">
            {words ? `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}, about ${minutesFor(words)} min, ${chapters.length} ${chapters.length === 1 ? "chapter" : "chapters"}` : "Nothing written yet"}
            {touched && (kept ? " · Draft kept on this device" : " · No room for a draft on this device, so save it soon")}
          </p>
          <label className="mt-5 flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" checked={ownWork} onChange={(e) => setOwnWork(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-butter" />
            <span>I wrote this story myself<span className="mt-1 block text-xs text-soft">You can invite friends to listen together only to a story that is your own.</span></span>
          </label>
          {error && <p role="alert" className="mt-4 text-sm text-romantic">{error}</p>}
          <button disabled={busy} className="cta mt-6">{busy ? "Saving…" : story ? "Save changes" : "Save and choose voices"}</button>
        </div>
        <div className="max-sm:order-first max-sm:hidden"><Cover title={title} className="shadow-xl shadow-black/40" /></div>
        <div id="story-help" className="border-t border-line pt-4 text-sm leading-relaxed text-soft sm:col-span-2">
          <p><span className="text-paper">Chapters:</span> start a line with # and a name, or write “Chapter 2”.</p>
          <p className="mt-1.5"><span className="text-paper">Voices:</span> put speech in quotation marks and say who speaks, as in “Where were you?” asked Nora. Whoever is named twice or more gets a voice of their own. The narrator reads the rest.</p>
          {story && <p className="mt-1.5"><span className="text-paper">Recordings:</span> only chapters you change are recorded again.</p>}
        </div>
      </form>
    </main>
  );
}
