import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { cleanCast, fullCast, madeWith, MEN, OTHER_MEN, recast, WOMEN, type ManVoice } from "../lib/player/cast";
import { basicNote, chooseProvider, deviceOf } from "../lib/player/choose";
import { direct } from "../lib/player/direction";
import type { Segment } from "../lib/types";
import { DATABASE_STOP_MB, MAX_RECORDINGS_MB, roomLeft } from "../lib/upload-limit";

const phone = { studio: false, elevenlabs: false };
const laptop = { studio: true, elevenlabs: false };

test("the synced recording comes first, on every device", () => {
  for (const device of [phone, laptop, { studio: true, elevenlabs: true }])
    for (const type of [null, "studio", "browser", "elevenlabs"] as const) assert.equal(chooseProvider({ ...device, recording: "current", type }), "recording");
});

test("without a recording: Studio where it works, Basic only as the last choice", () => {
  assert.equal(chooseProvider({ ...laptop, recording: null }), "studio");
  assert.equal(chooseProvider({ ...phone, recording: null }), "browser");
  assert.equal(chooseProvider({ ...phone, recording: null, type: "studio" }), "browser");
  // A type this device cannot do is passed over.
  assert.equal(chooseProvider({ ...laptop, recording: null, type: "elevenlabs" }), "studio");
});

test("ElevenLabs is only used when somebody picked it", () => {
  const paid = { studio: false, elevenlabs: true };
  assert.equal(chooseProvider({ ...paid, recording: null }), "browser");
  assert.equal(chooseProvider({ ...paid, studio: true, recording: null }), "studio");
  assert.equal(chooseProvider({ ...paid, recording: "outdated" }), "recording");
  assert.equal(chooseProvider({ ...paid, recording: null, type: "elevenlabs" }), "elevenlabs");
  assert.equal(chooseProvider({ ...paid, recording: null, byHand: "elevenlabs" }), "elevenlabs");
});

test("an outdated recording is replaced on a laptop, but beats Basic on a phone", () => {
  assert.equal(chooseProvider({ ...laptop, recording: "outdated" }), "studio");
  assert.equal(chooseProvider({ ...phone, recording: "outdated" }), "recording");
});

test("a choice by hand counts, when the device can do it", () => {
  assert.equal(chooseProvider({ ...laptop, recording: "current", byHand: "studio" }), "studio");
  assert.equal(chooseProvider({ ...phone, recording: "current", byHand: "studio" }), "recording");
  assert.equal(chooseProvider({ ...laptop, recording: null, byHand: "recording" }), "studio");
});

test("devices are told apart", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  assert.equal(deviceOf(mac, 0), "computer");
  assert.equal(deviceOf(mac, 5), "tablet"); // an iPad
  assert.equal(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0", 10), "computer"); // with a touch screen
  assert.equal(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Mobile/15E148 Safari/604.1", 5), "phone");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/140.0 Mobile Safari/537.36", 5), "phone");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 16; SM-X710) Chrome/140.0 Safari/537.36", 5), "tablet");
  assert.equal(basicNote("phone"), "This phone can't make this voice. Make this chapter on your laptop to hear the same voice here.");
});

test("every voice has a fixed ID with a file of its own, and is American", () => {
  for (const id of [...Object.keys(WOMEN), ...Object.keys(OTHER_MEN), ...Object.values(MEN).map((m) => m.voice)]) {
    assert.match(id, /^a[fm]_/);
    assert.ok(existsSync(`public/vendor/voices/${id}.bin`), id);
  }
});

test("the same choices give the same person, whatever device asks", () => {
  const stored = JSON.parse(JSON.stringify(fullCast({ man: "husky", woman: "af_bella", otherMan: "am_puck" })));
  const line = (pov: "male" | "female", other = false): Segment[] => [{ text: "“Come here.”", pov, mood: "neutral", rate: 1, pauseAfterMs: 0, paragraph: 0, ...(other ? { other } : {}) }];
  assert.equal(direct(line("male"), 0, stored).voice, "am_liam");
  assert.equal(direct(line("male", true), 0, stored).voice, "am_puck");
  assert.equal(direct(line("female", true), 0, stored).voice, "af_heart");
  assert.equal(direct([{ ...line("female")[0], text: "I walk home." }], 0, stored).voice, "af_bella");
});

test("two people never share a voice", () => {
  for (const man of Object.keys(MEN) as ManVoice[])
    for (const otherMan of Object.keys(OTHER_MEN))
      for (const woman of Object.keys(WOMEN))
        for (const otherWoman of Object.keys(WOMEN)) {
          const c = fullCast({ man, otherMan, woman, otherWoman });
          assert.notEqual(MEN[c.man].voice, c.otherMan);
          assert.notEqual(c.woman, c.otherWoman);
        }
});

test("a book keeps its own male voice when the account's changes", () => {
  assert.equal(fullCast(undefined, "husky").man, "husky");
  assert.equal(fullCast({ man: "manly" }, "husky").man, "manly");
  assert.equal(fullCast(undefined, "gone").man, "manly");
});

test("changing any voice makes the old audio outdated, and changing back makes it good again", () => {
  const usual = fullCast(null);
  for (const change of [{ man: "deep" }, { woman: "af_bella" }, { otherMan: "am_puck" }, { otherWoman: "af_nicole" }, { narrator: "male" }] as const) {
    const next = recast(usual, change);
    assert.notEqual(madeWith(next), madeWith(usual), JSON.stringify(change));
    assert.match(madeWith(next), /^[\w-]{1,80}$/);
    const [key] = Object.keys(change) as (keyof typeof usual)[];
    assert.equal(madeWith(recast(next, { [key]: usual[key] })), madeWith(usual));
  }
});

test("recordings from before lines had feelings are made again", () => {
  assert.equal(madeWith({ narrator: "auto", man: "manly" }), "3-manly");
  assert.equal(madeWith(fullCast(null, "deep")), "3-deep");
});

test("voices that do not exist are dropped", () => {
  assert.deepEqual(cleanCast({ man: "robot", woman: "bf_emma", narrator: "auto", otherMan: "toString", extra: 1 }), { narrator: "auto" });
  assert.deepEqual(cleanCast("x"), {});
});

test("recording stops at the listener's limit and before the shared database is full", () => {
  const mb = 1048576;
  assert.equal(roomLeft({ mine: 0, all: 0 }), MAX_RECORDINGS_MB * mb);
  assert.equal(roomLeft({ mine: MAX_RECORDINGS_MB * mb, all: 0 }), 0);
  assert.equal(roomLeft({ mine: 5 * mb, all: (DATABASE_STOP_MB - 3) * mb }), 3 * mb);
  assert.equal(roomLeft({ mine: 0, all: 600 * mb }), 0);
  assert.ok(DATABASE_STOP_MB + 16 * 3 < 512, "even the biggest recording being replaced fits");
});
