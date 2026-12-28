import assert from "node:assert/strict";
import { test } from "node:test";
import { lineAt, recorder, timeOf } from "../lib/player/recording";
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
  assert.ok(Math.abs(blob.size - 8 * 4000) < 2500, `32 kbps, got ${blob.size}`);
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
