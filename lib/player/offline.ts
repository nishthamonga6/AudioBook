import { api } from "../api";
import { isSilent } from "../upload-limit";
import type { ChapterData, ChapterMeta } from "../types";
import { loadRecording } from "./recording";

/** A chapter kept on this device, so it plays without internet. */
export interface SavedChapter {
  id: string;
  userId: string;
  bookId: string;
  bookTitle: string;
  meta: ChapterMeta;
  data: ChapterData;
  bytes: number;
}
export interface Progress {
  lastPositionSeconds?: number;
  isCompleted?: boolean;
}
/** pending: the server has not heard about this yet. */
interface StoredProgress extends Progress {
  id: string;
  pending: boolean;
  change: number;
}

const AMBIENT = "voxbook-ambient"; // public/sw.js serves from it
type Store = "chapters" | "audio" | "progress";

let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("voxbook", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("chapters", { keyPath: "id" });
      req.result.createObjectStore("audio");
      req.result.createObjectStore("progress", { keyPath: "id" });
    };
    req.onsuccess = () => {
      req.result.onclose = () => (opening = null); // iPhones close it now and then
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

/** Runs one all-or-nothing change, or one read. */
async function run<T>(stores: Store[], mode: IDBTransactionMode, work: (store: (name: Store) => IDBObjectStore) => IDBRequest<T> | void) {
  const db = await open();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work((name) => tx.objectStore(name));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

// ---- The list of saved chapters, for the screen

const NONE: SavedChapter[] = [];
let list: SavedChapter[] | null = null; // null until it has been read
const listeners = new Set<() => void>();
async function refresh() {
  const all = await run<SavedChapter[]>(["chapters"], "readonly", (s) => s("chapters").getAll()).catch(() => NONE);
  list = (all ?? NONE).sort((a, b) => a.bookTitle.localeCompare(b.bookTitle) || a.meta.chapterNumber - b.meta.chapterNumber);
  listeners.forEach((fn) => fn());
}
export const savedChapters = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    if (!list) void refresh();
    return () => void listeners.delete(fn);
  },
  get: () => list,
};

// ---- Saving and removing

export async function saveChapter(from: Pick<SavedChapter, "userId" | "bookId" | "bookTitle" | "meta">, onProgress: (part: number) => void) {
  await syncProgress(); // the server's place replaces the one kept here
  // Asked again, because the recording may be newer than the page.
  const data = await api<ChapterData>("/api/analyze-chapter", "POST", { chapterId: from.meta.id, quick: true });
  if (data.blocked || !data.audio) throw new Error("This chapter has no recording to save.");
  const audio = await (await loadRecording(data.id, data.audio, onProgress)).arrayBuffer();
  // The background music is an extra: without it the chapter still plays.
  const ambient = await caches.open(AMBIENT).catch(() => null);
  for (const track of new Set(data.score)) {
    const url = `/ambient/mood-${track}.wav`;
    if (ambient && !(await ambient.match(url))) await ambient.add(url).catch(() => {});
  }
  const chapter: SavedChapter = { ...from, id: data.id, data, bytes: audio.byteLength };
  const progress: StoredProgress = { id: data.id, lastPositionSeconds: data.lastPositionSeconds, isCompleted: from.meta.isCompleted, pending: false, change: 0 };
  try {
    await run(["chapters", "audio", "progress"], "readwrite", (s) => {
      s("chapters").put(chapter);
      s("audio").put(audio, data.id); // plain bytes: iPhones have lost stored Blobs
      s("progress").put(progress);
    });
  } catch (err) {
    throw new Error((err as Error)?.name === "QuotaExceededError" ? "There is not enough space on this device." : "This device could not save the chapter.");
  }
  void navigator.storage?.persist?.().catch(() => {}); // asks the browser not to tidy it away
  await refresh();
}

export async function removeSaved(match: (c: SavedChapter) => boolean) {
  const all = (await run<SavedChapter[]>(["chapters"], "readonly", (s) => s("chapters").getAll()).catch(() => NONE)) ?? NONE;
  const gone = all.filter(match);
  if (!gone.length) return;
  await run(["chapters", "audio", "progress"], "readwrite", (s) => {
    for (const { id } of gone) for (const name of ["chapters", "audio", "progress"] as const) s(name).delete(id);
  });
  if (gone.length === all.length) await caches.delete(AMBIENT).catch(() => false);
  await refresh();
}

/** Bytes the background music of the saved chapters takes. */
export async function ambientBytes() {
  const cache = await caches.open(AMBIENT).catch(() => null);
  const files = cache ? await cache.matchAll() : [];
  return (await Promise.all(files.map((f) => f.blob()))).reduce((n, b) => n + b.size, 0);
}

// ---- Playing

export async function savedData(id: string): Promise<ChapterData | null> {
  const saved = await run<SavedChapter>(["chapters"], "readonly", (s) => s("chapters").get(id)).catch(() => undefined);
  if (!saved) return null;
  const progress = await savedProgress(id);
  return { ...saved.data, audio: isSilent(saved.data.audio) ? null : saved.data.audio, lastPositionSeconds: progress?.lastPositionSeconds ?? 0 };
}

export const savedProgress = (id: string) => run<StoredProgress>(["progress"], "readonly", (s) => s("progress").get(id)).catch(() => undefined);

/** The recording: from this device when it is saved here, otherwise from the internet. */
export async function openRecording(id: string, audio: NonNullable<ChapterData["audio"]>): Promise<Blob> {
  const saved = await run<SavedChapter>(["chapters"], "readonly", (s) => s("chapters").get(id)).catch(() => undefined);
  if (saved?.data.audio?.make === audio.make) {
    const bytes = await run<ArrayBuffer>(["audio"], "readonly", (s) => s("audio").get(id)).catch(() => undefined);
    if (bytes?.byteLength === audio.size) return new Blob([bytes], { type: "audio/mpeg" });
  }
  return loadRecording(id, audio);
}

// ---- Your place in the book

const send = (id: string, progress: Progress) =>
  fetch(`/api/chapters/${id}`, {
    method: "PATCH",
    keepalive: true, // still sent when the tab is closing
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(progress),
  }).catch(() => null);

/**
 * Stores the place on the server. A saved chapter also remembers it here, and tells the server later when there is
 * no internet now.
 */
export async function saveProgress(id: string, progress: Progress) {
  const sending = send(id, progress); // first, because the page may be closing
  let change = 0;
  await run(["progress"], "readwrite", (s) => {
    const req = s("progress").get(id) as IDBRequest<StoredProgress | undefined>;
    req.onsuccess = () => {
      if (!req.result) return;
      change = req.result.change + 1;
      s("progress").put({ ...req.result, ...progress, pending: true, change });
    };
  }).catch(() => {});
  const res = await sending;
  if (res?.ok) return change ? settle(id, change) : undefined;
  if (change) return; // kept here, sent by syncProgress
  if (res?.status === 401) location.assign("/auth");
  throw new Error((await res?.json().catch(() => null))?.error ?? "No connection. Check your internet and try again.");
}

/** The server knows, unless something changed in the meantime. */
const settle = (id: string, change: number) =>
  run(["progress"], "readwrite", (s) => {
    const req = s("progress").get(id) as IDBRequest<StoredProgress | undefined>;
    req.onsuccess = () => {
      if (req.result?.change === change) s("progress").put({ ...req.result, pending: false });
    };
  }).then(() => {}, () => {});

export async function syncProgress() {
  const all = (await run<StoredProgress[]>(["progress"], "readonly", (s) => s("progress").getAll()).catch(() => [])) ?? [];
  for (const { id, pending, change, lastPositionSeconds, isCompleted } of all) {
    if (!pending) continue;
    const res = await send(id, { lastPositionSeconds, isCompleted });
    if (!res) return; // still no internet
    if (res.ok || res.status === 404) await settle(id, change);
  }
}
