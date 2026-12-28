import { keptType } from "./choices";
import { deviceOf } from "./choose";
import type { Direction } from "./direction";

// One worker for the whole visit, so the model is loaded once and shared by every chapter.
interface Job {
  id: number;
  keep?: boolean;
  key?: string;
  message: object;
  resolve: (blob: Blob) => void;
  reject: (e: Error) => void;
}
let worker: Worker | null = null;
let current: Job | null = null;
let waiting: Job[] = [];
let nextId = 1;

/** null = not started or ready, number = percent downloaded. */
let progress: number | null = null;
const listeners = new Set<() => void>();
const report = (p: number | null) => {
  progress = p;
  listeners.forEach((fn) => fn());
};
export const studioProgress = {
  subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
  get: () => progress,
};

const READY_FLAG = "voxbook-studio-ready";
let ready = false;
/** True when lines can be made now, or within seconds because nothing has to be downloaded. */
export const studioReady = () => ready;

/** For pages before the reader: wakes the voices early if this device will use them. */
export async function warmIfUseful() {
  if ((keptType() ?? "studio") === "studio" && (await studioSupported())) await warmStudio(true);
}

/** Is the model already on this device or on this server? */
async function studioIsNear() {
  if (localStorage.getItem(READY_FLAG) === "1") return true;
  return fetch("/models/kokoro.onnx", { method: "HEAD" }).then((r) => r.ok, () => false);
}

export async function studioSupported() {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<object | null> } }).gpu;
    // The voices need more memory than a phone or tablet gives a page.
    return deviceOf(navigator.userAgent, navigator.maxTouchPoints) === "computer" && Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}

function pump() {
  if (current || !waiting.length) return;
  current = waiting.shift()!;
  if (!worker) {
    worker = new Worker("/studio-worker.js", { type: "module" });
    report(0);
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") return report(data.percent);
      if (!current || data.id !== current.id) return;
      const job = current;
      current = null;
      if (data.type !== "error") ready = true;
      if (progress !== null) report(null);
      if (data.type === "error") job.reject(new Error("The expressive voice could not start."));
      else {
        localStorage.setItem(READY_FLAG, "1");
        job.resolve(new Blob(data.wav ? [data.wav] : [], { type: "audio/wav" }));
      }
      pump();
    };
    worker.onerror = () => {
      const failed = [current, ...waiting];
      worker?.terminate();
      worker = null;
      current = null;
      waiting = [];
      report(null);
      failed.forEach((j) => j?.reject(new Error("The expressive voice could not start.")));
    };
  }
  worker.postMessage({ ...current.message, id: current.id });
}

function enqueue(message: object, urgent: boolean, keep = false, key?: string) {
  return new Promise<Blob>((resolve, reject) => {
    const job: Job = { id: nextId++, message, resolve, reject, keep, key };
    if (urgent) {
      // The listener jumped: lines prepared for the old place are no longer needed.
      waiting.forEach((j) => j.keep || j.reject(new Error("dropped")));
      waiting = [...waiting.filter((j) => j.keep), job];
    } else waiting.push(job);
    pump();
  });
}

let warming: Promise<void> | null = null;
/** Loads the voices ahead of time. With `onlyIfNear`, never starts a big download. */
export function warmStudio(onlyIfNear = false) {
  warming ??= (async () => {
    const near = await studioIsNear();
    if (near) ready = true;
    else if (onlyIfNear) return void (warming = null);
    await enqueue({ type: "load" }, false, true);
  })().catch(() => {
    ready = false;
    warming = null;
  });
  return warming;
}
// Lines heard live are used again for the recording of the same chapter, instead of being made twice.
const made = new Map<string, Promise<Blob>>();
export function studioClip(text: string, direction: Direction, urgent: boolean) {
  const key = JSON.stringify([text, direction]);
  const known = made.get(key);
  // Somebody is waiting for this line now, so it must not stay at the back of the queue.
  if (known && !(urgent && waiting.some((j) => j.key === key))) return known;
  const clip = enqueue({ type: "speak", text, direction }, urgent, false, key);
  made.set(key, clip);
  clip.catch(() => made.get(key) === clip && made.delete(key));
  if (made.size > 500) made.delete(made.keys().next().value!);
  return clip;
}
