import assert from "node:assert/strict";
import { test } from "node:test";
import { perform, sceneMoods, scoreScenes, settleNarrator } from "../lib/analysis/scenes";
import type { Mood, Pov, Segment } from "../lib/types";

const line = (text: string, mood: Mood = "neutral", pov: Pov = "narrator"): Segment => ({ text, mood, pov, rate: 1, pauseAfterMs: 200, paragraph: 0 });
const many = (n: number, f: (i: number) => Segment) => Array.from({ length: n }, (_, i) => f(i));

test("one storyteller per chapter, spoken lines keep their own voice", () => {
  const s = [...many(8, (i) => line("I walked to my car.", "neutral", i % 3 ? "male" : "narrator")), line("“Stop there,” ", "neutral", "female")];
  assert.deepEqual([...new Set(settleNarrator(s).map((x) => x.pov))], ["male", "female"]);
  assert.equal(settleNarrator(s, "female")[0].pov, "female");
  assert.equal(settleNarrator(s, "none")[0].pov, "narrator");
});

test("plain lines inside a scene do not break it up", () => {
  const s = many(60, (i) => line("He watched the empty street and waited for her to move.", i % 3 ? "neutral" : "suspense"));
  assert.deepEqual([...new Set(sceneMoods(s))], ["suspense"]);
  assert.ok(perform(s).every((x, i) => x.mood === "suspense" && (i % 3 === 0 || x.rate < 1)));
});

test("a real change of scene changes the music, once", () => {
  const s = [...many(40, () => line("They ate breakfast and talked about the weather today.")), ...many(40, () => line("Her lips moved over his skin and he pulled her closer.", "sensual"))];
  const score = scoreScenes(s);
  assert.equal(score[0], "neutral");
  assert.equal(score.at(-1), "sensual");
  assert.equal(score.filter((x, i) => i && x !== score[i - 1]).length, 1);
});

test("fights and grief get their own music", () => {
  assert.equal(scoreScenes(many(30, () => line("He fired the gun and a bullet hit the wall.", "suspense")))[5], "action");
  assert.equal(scoreScenes(many(30, () => line("Tears fell as she stood at the grave, sobbing.", "dramatic")))[5], "sad");
  assert.equal(scoreScenes(many(30, () => line("Something moved in the dark behind the curtain.", "suspense")))[5], "suspense");
});
