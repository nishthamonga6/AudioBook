import type { ChapterData, ChapterMeta } from "../types";
import { api } from "../api";
import { buildTimeline } from "../timeline";
import { AUDIO_KBPS, FULL } from "../upload-limit";
import { direct, madeWith, withScenePauses, type Cast } from "./direction";
import { spokenText } from "./heat";
import { checkAudible, recorder, storeRecording } from "./recording";
import { studioClip } from "./studio";

/** One chapter, with the voices of its own book. */
export interface Job {
  id: string;
  speakers?: string[];
  cast: Cast;
}
type Wanted = Pick<ChapterMeta, "id" | "speakers">;
const tagOf = (job: Job) => madeWith(job.cast, job.speakers);
export interface MakerState {
  /** Chapters still to do; the first one is being made. */
  queue: Job[];
  /** 0 to 1, of the first one. */
  progress: number;
  done: { id: string; made: string }[];
  error: string;
  /** Waiting, because the listener needs the voices now. */
  held: boolean;
}
// Kept outside the page, so it carries on while the listener opens other chapters or the library.
let state: MakerState = { queue: [], progress: 0, done: [], error: "", held: false };
let running = false;
const listeners = new Set<() => void>();
const set = (patch: Partial<MakerState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
export const maker = {
  subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
  get: () => state,
  add(chapters: Wanted[], cast: Cast) {
    localStorage.removeItem(OFF);
    byHand = true;
    set({ queue: [...state.queue, ...jobs(chapters, cast)], error: "" });
    void work();
  },
  /** Without anybody asking: chapters opened on this computer, so that the phone has them too. */
  auto(chapters: Wanted[], cast: Cast) {
    const fresh = jobs(chapters, cast).filter((job) => !tried.has(job.id + tagOf(job)));
    if (localStorage.getItem(OFF) || state.error || !fresh.length) return;
    set({ queue: [...state.queue, ...fresh] });
    void work();
  },
  /** The voices of a book changed: what is waiting or half made is made with the new ones. */
  recast(chapterIds: string[], cast: Cast) {
    const old = (job: Job) => chapterIds.includes(job.id) && tagOf(job) !== tagOf({ ...job, cast });
    if (state.queue.some(old)) set({ queue: state.queue.map((job) => (old(job) ? { ...job, cast } : job)) });
  },
  /** Recordings were deleted, so there is room again. */
  freed() {
    tried.clear();
    set({ error: "" });
  },
  stop() {
    localStorage.setItem(OFF, "1");
    set({ queue: [], progress: 0 });
  },
  /** Live reading comes first: both together would make the voice stutter. */
  hold(held: boolean) {
    if (held !== state.held) set({ held });
  },
};
const OFF = "voxbook-auto-record-off";
const jobs = (chapters: Wanted[], cast: Cast): Job[] => chapters.filter(({ id }) => !state.queue.some((job) => job.id === id)).map(({ id, speakers }) => ({ id, speakers, cast }));
const tried = new Set<string>();
let byHand = false;
const unheld = () =>
  new Promise<void>((resolve) => {
    if (!state.held) return resolve();
    const check = () => !state.held && (listeners.delete(check), resolve());
    listeners.add(check);
  });

const warn = (e: BeforeUnloadEvent) => byHand && e.preventDefault();

async function make(job: Job) {
  const { id, cast } = job;
  const wanted = () => state.queue[0] === job;
  const analyse = () => api<ChapterData>("/api/analyze-chapter", "POST", { chapterId: id, quick: false });
  let data = await analyse();
  // The AI was busy. A recording is kept, so it is worth one more try.
  if (data.source === "rules" && !data.blocked && data.notice && wanted()) {
    await new Promise((r) => setTimeout(r, 20_000));
    data = await analyse();
  }
  if (data.blocked || !data.segments.length) return;
  const lines = withScenePauses(data.segments);
  // Asked before the work, not after it. Lines come out a little longer or shorter than estimated.
  const { left } = await api<{ left: number }>(`/api/audio?for=${id}`, "GET");
  if (buildTimeline(lines).total * 1.2 * AUDIO_KBPS * 125 > left) throw new Error(FULL);
  const tape = await recorder();
  for (let i = 0; i < lines.length; i++) {
    await unheld();
    if (!wanted()) return;
    // When the listener jumps in the text, waiting lines are thrown away: ask again.
    const clip = async (): Promise<Blob> => studioClip(spokenText(lines, i), direct(lines, i, cast), false).catch((e: Error) => (e.message === "dropped" ? clip() : Promise.reject(e)));
    tape.line(await (await clip()).arrayBuffer(), lines[i].pauseAfterMs);
    set({ progress: ((i + 1) / lines.length) * 0.98 });
  }
  if (!wanted()) return;
  const finished = tape.finish();
  await checkAudible(finished.blob);
  await storeRecording(id, finished, tagOf(job));
  set({ done: [...state.done, { id, made: tagOf(job) }] });
}

async function work() {
  if (running) return;
  running = true;
  // Two open tabs would make the same chapters twice.
  await navigator.locks.request("voxbook-maker", { ifAvailable: true }, async (lock) => {
    if (lock) return workThrough();
    set({ queue: [], error: byHand ? "VoxBook is already recording in another tab." : "" });
  });
  running = false;
  byHand = false;
}

async function workThrough() {
  window.addEventListener("beforeunload", warn);
  while (state.queue.length) {
    const [job] = state.queue;
    set({ progress: 0 });
    tried.add(job.id + tagOf(job));
    try {
      await make(job);
    } catch (e) {
      set({ queue: [], error: (e as Error).message });
    }
    if (state.queue[0] === job) set({ queue: state.queue.slice(1) });
  }
  window.removeEventListener("beforeunload", warn);
}
