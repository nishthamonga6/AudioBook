import assert from "node:assert/strict";
import { test } from "node:test";
import { AWAKE, FADE_MS, fadeAt } from "../lib/player/bedtime";
import { NarrationEngine } from "../lib/player/engine";
import type { Segment } from "../lib/types";

test("nothing changes until the last five minutes, then it fades in small steps", () => {
  assert.deepEqual(fadeAt(FADE_MS * 3), AWAKE);
  assert.deepEqual(fadeAt(FADE_MS), AWAKE);
  let before = AWAKE;
  for (let left = FADE_MS; left >= 0; left -= 2000) {
    const now = fadeAt(left);
    assert.ok(now.volume <= before.volume && now.rate <= before.rate);
    assert.ok(before.volume - now.volume < 0.02 && before.rate - now.rate < 0.01, "no step is big enough to hear");
    before = now;
  }
  assert.deepEqual(fadeAt(0), { volume: 0.08, rate: 0.8 });
  assert.deepEqual(fadeAt(-5000), fadeAt(0));
});

test("the player turns down on top of the chosen speed, and comes back", () => {
  const audio = { volume: 1, playbackRate: 1, pause() {} } as unknown as HTMLAudioElement;
  const line: Segment = { text: "The rain falls.", pov: "narrator", mood: "neutral", rate: 1, pauseAfterMs: 0, paragraph: 0 };
  const none = async () => new Blob();
  const engine = new NarrationEngine([line], { studio: none, elevenlabs: none }, audio, { able: false, ready: () => false, warm() {} }, null, { startAt: 0, speed: 1.5, provider: "studio" });
  engine.setDim({ volume: 0.5, rate: 0.8 });
  assert.equal(audio.volume, 0.5);
  assert.ok(Math.abs(audio.playbackRate - 1.2) < 1e-9);
  engine.setSpeed(1);
  assert.equal(audio.playbackRate, 0.8);
  engine.setDim(AWAKE);
  assert.deepEqual([audio.volume, audio.playbackRate, engine.state.speed], [1, 1, 1]);
});
