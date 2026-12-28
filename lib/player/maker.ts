import type { ChapterData } from "../types";
import { api } from "../api";
import { direct, madeWith, withScenePauses, type Cast } from "./direction";
import { spokenText } from "./heat";
import { recorder, storeRecording } from "./recording";
import { studioClip } from "./studio";

export interface MakerState {
  /** Chapters still to do; the first one is being made. */
  queue: string[];
  /** 0 to 1, of the first one. */
  progress: number;
  done: string[];
  error: string;
  /** Waiting, because the listener needs the voices now. */
  held: boolean;
}
// Kept outside the page, so it carries on while the listener opens other chapters or the library.
let state: MakerState = { queue: [], progress: 0, done: [], error: "", held: false };
let cast: Cast = { narrator: "auto", man: "manly" };
let running = false;
const listeners = new Set<() => void>();
const set = (patch: Partial<MakerState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
export const maker = {
  subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
  get: () => state,
  add(chapterIds: string[], chosen: Cast) {
    cast = chosen;
    localStorage.removeItem(OFF);
    byHand = true;
    set({ queue: [...state.queue, ...chapterIds.filter((id) => !state.queue.includes(id))], error: "" });
    void work();
  },
  /** Without anybody asking: chapters opened on this computer, so that the phone has them too. */
  auto(chapterIds: string[], chosen: Cast) {
    const fresh = chapterIds.filter((id) => !tried.has(id + madeWith(chosen)) && !state.queue.includes(id));
    if (localStorage.getItem(OFF) || state.error || !fresh.length) return;
    if (!running) cast = chosen;
    if (madeWith(cast) !== madeWith(chosen)) return;
    set({ queue: [...state.queue, ...fresh] });
    void work();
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
const tried = new Set<string>();
let byHand = false;
const unheld = () =>
  new Promise<void>((resolve) => {
    if (!state.held) return resolve();
    const check = () => !state.held && (listeners.delete(check), resolve());
    listeners.add(check);
  });

const warn = (e: BeforeUnloadEvent) => byHand && e.preventDefault();

async function make(id: string) {
  const wanted = () => state.queue[0] === id;
  const analyse = () => api<ChapterData>("/api/analyze-chapter", "POST", { chapterId: id, quick: false });
  let data = await analyse();
  // The AI was busy. A recording is kept, so it is worth one more try.
  if (data.source === "rules" && !data.blocked && data.notice && wanted()) {
    await new Promise((r) => setTimeout(r, 20_000));
    data = await analyse();
  }
  if (data.blocked || !data.segments.length) return;
  const lines = withScenePauses(data.segments);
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
  await storeRecording(id, tape.finish(), madeWith(cast));
  set({ done: [...state.done, id] });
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
    const [id] = state.queue;
    set({ progress: 0 });
    tried.add(id + madeWith(cast));
    try {
      await make(id);
    } catch (e) {
      set({ queue: [], error: (e as Error).message });
    }
    if (state.queue[0] === id) set({ queue: state.queue.slice(1) });
  }
  window.removeEventListener("beforeunload", warn);
}
