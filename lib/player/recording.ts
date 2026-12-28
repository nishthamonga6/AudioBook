import type { ChapterAudio, Segment } from "../types";
import { AUDIO_KBPS, PIECE_BYTES } from "../upload-limit";

const RATE = 24000; // what the voice model makes

/** Joins lines and the silences between them into one MP3, which every phone, tablet and computer can play. */
export async function recorder() {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(1, RATE, AUDIO_KBPS);
  const parts: Uint8Array[] = [];
  const cues: number[] = [];
  let samples = 0;
  const add = (pcm: Int16Array) => {
    for (let i = 0; i < pcm.length; i += 1152 * 20) parts.push(new Uint8Array(encoder.encodeBuffer(pcm.subarray(i, i + 1152 * 20))));
    samples += pcm.length;
  };
  return {
    line(wav: ArrayBuffer, pauseAfterMs: number) {
      cues.push(Math.round((samples / RATE) * 1000) / 1000);
      add(new Int16Array(wav, 44));
      add(new Int16Array(Math.round((pauseAfterMs / 1000) * RATE)));
    },
    finish() {
      parts.push(new Uint8Array(encoder.flush()));
      return { blob: new Blob(parts as BlobPart[], { type: "audio/mpeg" }), cues, seconds: samples / RATE };
    },
  };
}

/** Listens to the beginning of a finished recording. A silent one must never replace a voice. */
export async function checkAudible(blob: Blob) {
  const start = await blob.slice(0, 100_000).arrayBuffer();
  const sound = (await new OfflineAudioContext(1, RATE, RATE).decodeAudioData(start)).getChannelData(0);
  if (!sound.some((x) => Math.abs(x) > 0.02)) throw new Error("The recording came out silent, so it was not kept.");
}

/** The line being heard at a moment of the recording, and how far into it. */
export function lineAt({ cues, seconds }: Pick<ChapterAudio, "cues" | "seconds">, segments: Segment[], time: number) {
  const index = Math.max(0, cues.findLastIndex((c) => c <= time));
  const pause = (segments[index]?.pauseAfterMs ?? 0) / 1000;
  const length = Math.max(0.1, (cues[index + 1] ?? seconds) - cues[index] - pause);
  return { index, fraction: Math.min(1, Math.max(0, (time - cues[index]) / length)) };
}

/** The other way round. */
export function timeOf({ cues, seconds }: Pick<ChapterAudio, "cues" | "seconds">, segments: Segment[], index: number, fraction: number) {
  const pause = (segments[index]?.pauseAfterMs ?? 0) / 1000;
  const length = Math.max(0.1, (cues[index + 1] ?? seconds) - cues[index] - pause);
  return Math.min(seconds, cues[index] + length * fraction);
}

/** Fetches a finished recording. It comes in parts, because Vercel cannot send it whole. */
export async function loadRecording(chapterId: string, { make, pieces, size }: ChapterAudio, onProgress?: (part: number) => void, from = `/api/chapters/${chapterId}/audio?`): Promise<Blob> {
  let done = 0;
  const parts = await Promise.all(
    Array.from({ length: pieces }, async (_, index) => {
      for (let tries = 1; ; tries++) {
        const res = await fetch(`${from}make=${make}&index=${index}`).catch(() => null);
        const part = res?.ok ? await res.blob().catch(() => null) : null; // the connection can also drop halfway
        if (part) {
          onProgress?.(++done / pieces);
          return part;
        }
        if (tries === 3 || (res && !res.ok && res.status < 500)) throw new Error("The recording did not load.");
        await new Promise((r) => setTimeout(r, tries * 1000));
      }
    }),
  );
  const blob = new Blob(parts, { type: "audio/mpeg" });
  if (blob.size !== size) throw new Error("The recording did not load completely.");
  return blob;
}

/** Stores a finished recording with the chapter. */
export async function storeRecording(chapterId: string, made: { blob: Blob; cues: number[]; seconds: number }, how: string): Promise<ChapterAudio> {
  const make = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
  const url = `/api/chapters/${chapterId}/audio`;
  const send = async (target: string, init: RequestInit) => {
    for (let tries = 1; ; tries++) {
      const res = await fetch(target, init).catch(() => null);
      if (res?.ok) return;
      if (tries === 4 || (res && res.status < 500)) {
        throw new Error((await res?.json().catch(() => null))?.error ?? "The recording could not be stored. Check your internet.");
      }
      await new Promise((r) => setTimeout(r, tries * 1500));
    }
  };
  const pieces = Math.ceil(made.blob.size / PIECE_BYTES);
  for (let index = 0; index < pieces; index++) {
    await send(`${url}?make=${make}&index=${index}`, { method: "POST", body: made.blob.slice(index * PIECE_BYTES, (index + 1) * PIECE_BYTES) });
  }
  const audio = { make, size: made.blob.size, seconds: made.seconds, cues: made.cues, made: how };
  await send(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(audio) });
  return { ...audio, pieces };
}
