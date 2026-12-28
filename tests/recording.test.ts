import assert from "node:assert/strict";
import { test } from "node:test";
import { lineAt, recorder, timeOf } from "../lib/player/recording";
import { AUDIO_KBPS, isSilent } from "../lib/upload-limit";
import type { Segment } from "../lib/types";

const line = (pauseAfterMs: number): Segment => ({ text: "A line.", pov: "male", mood: "neutral", rate: 1, pauseAfterMs, paragraph: 0 });
const tone = (seconds: number) => {
  const wav = new ArrayBuffer(44 + Math.round(seconds * 24000) * 2);
  new Int16Array(wav, 44).forEach((_, i, a) => (a[i] = Math.sin(i / 20) * 9000));
  return wav;
};

test("a recording is one small MP3 that knows where every line starts", async () => {
  const tape = await recorder();
  tape.line(tone(2), 500);
  tape.line(tone(3), 1000);
  tape.line(tone(1.5), 0);
  const { blob, cues, seconds } = tape.finish();
  assert.deepEqual(cues, [0, 2.5, 6.5]);
  assert.equal(seconds, 8);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.ok(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0, "starts with an MP3 frame");
  assert.equal(bytes[3] >> 6, 3, "mono");
  // Any other sample rate than the voice's own goes through a part of the encoder that writes silence.
  assert.equal((bytes[1] >> 3) & 3, 2, "MPEG 2");
  assert.equal((bytes[2] >> 2) & 3, 1, "24000 Hz, like the voice");
  assert.ok(Math.abs(blob.size - 8 * AUDIO_KBPS * 125) < 2500, `${AUDIO_KBPS} kbps, got ${blob.size}`);
  // Sound fills the frames; silence leaves them nearly all zero.
  assert.ok(bytes.filter((b) => b !== 0).length > bytes.length * 0.6, "there is sound in it");
  assert.ok(!isSilent({ size: blob.size, seconds }));
});

test("time and line translate both ways, pauses included", () => {
  const audio = { cues: [0, 2.5, 6.5], seconds: 8 };
  const s = [line(500), line(1000), line(0)];
  assert.deepEqual(lineAt(audio, s, 1), { index: 0, fraction: 0.5 });
  assert.deepEqual(lineAt(audio, s, 2.3), { index: 0, fraction: 1 });
  assert.equal(lineAt(audio, s, 2.5).index, 1);
  assert.equal(timeOf(audio, s, 1, 0.5), 4);
  for (const i of [0, 1, 2]) for (const f of [0, 0.3, 0.9]) {
    const back = lineAt(audio, s, timeOf(audio, s, i, f));
    assert.ok(back.index === i && Math.abs(back.fraction - f) < 1e-9);
  }
});

test("the silent recordings of 28 December are not used, others are", () => {
  assert.ok(isSilent({ size: 604682, seconds: 151.0965 })); // a real one
  assert.ok(!isSilent({ size: 151 * 5000, seconds: 151 }) && !isSilent({ size: 151 * 6000, seconds: 151 }));
  assert.ok(!isSilent(null));
});
