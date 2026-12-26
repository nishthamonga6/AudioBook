import type { ChapterData } from "../types";
import { api } from "../api";
import { direct, withScenePauses, type Cast } from "./direction";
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
}
// Kept outside the page, so it carries on while the listener opens other chapters or the library.
let state: MakerState = { queue: [], progress: 0, done: [], error: "" };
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
    set({ queue: [...state.queue, ...chapterIds.filter((id) => !state.queue.includes(id))], error: "" });
    void work();
  },
  stop: () => set({ queue: [], progress: 0 }),
};

const warn = (e: BeforeUnloadEvent) => e.preventDefault();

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
    if (!wanted()) return;
    // When the listener jumps in the text, waiting lines are thrown away: ask again.
    const clip = async (): Promise<Blob> => studioClip(spokenText(lines, i), direct(lines, i, cast), false).catch((e: Error) => (e.message === "dropped" ? clip() : Promise.reject(e)));
    tape.line(await (await clip()).arrayBuffer(), lines[i].pauseAfterMs);
    set({ progress: ((i + 1) / lines.length) * 0.98 });
  }
  if (!wanted()) return;
  await storeRecording(id, tape.finish());
  set({ done: [...state.done, id] });
}

async function work() {
  if (running) return;
  running = true;
  window.addEventListener("beforeunload", warn);
  while (state.queue.length) {
    const [id] = state.queue;
    set({ progress: 0 });
    try {
      await make(id);
    } catch (e) {
      set({ queue: [], error: (e as Error).message });
    }
    if (state.queue[0] === id) set({ queue: state.queue.slice(1) });
  }
  window.removeEventListener("beforeunload", warn);
  running = false;
}
