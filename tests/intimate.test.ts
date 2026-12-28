import assert from "node:assert/strict";
import { test } from "node:test";
import { perform } from "../lib/analysis/scenes";
import { direct, MEN, withScenePauses } from "../lib/player/direction";
import { heat, spokenText } from "../lib/player/heat";
import type { Mood, Pov, Segment } from "../lib/types";

const cast = { narrator: "auto", man: "manly" } as const;
const line = (text: string, pov: Pov, mood: Mood, paragraph: number): Segment => ({ text, pov, mood, rate: 0.85, pauseAfterMs: 600, paragraph });
const voices = (s: Segment[]) => s.map((_, i) => direct(s, i, cast).voice);

/** A chapter told by one adult, from an ordinary evening through an intimate scene to its end. */
const chapter = (me: "female" | "male") => {
  const you = me === "female" ? "male" : "female";
  const s: Segment[] = [];
  const add = (text: string, pov: Pov, mood: Mood) => s.push(line(text, pov, mood, s.length));
  for (let i = 0; i < 6; i++) add("I pour the wine and we talk about the day.", me, "neutral");
  for (let i = 0; i < 6; i++) add("Our lips meet slowly and I take my time.", me, "sensual");
  add("“Stay here, with me,”", you, "sensual");
  for (let i = 0; i < 4; i++) add("I gasp and moan, trembling, harder, faster.", me, "sensual");
  add("“Please, yes, don’t stop!”", me, "sensual");
  for (let i = 0; i < 3; i++) add("I cry out as the orgasm shatters through me.", me, "sensual");
  for (let i = 0; i < 8; i++) add("We lie still and listen to the rain.", me, "sensual");
  add("Morning comes. I scream at the news.", me, "dramatic");
  return s;
};

test("the storyteller keeps one voice through the whole chapter, spoken lines and intimate scene included", () => {
  for (const me of ["female", "male"] as const) {
    const s = chapter(me);
    const v = voices(s);
    assert.equal(new Set(v.filter((_, i) => s[i].pov === me)).size, 1, me);
    assert.equal(new Set(v).size, 2);
    assert.equal(v[0], me === "male" ? MEN.manly.voice : "af_heart");
    // His depth is part of who he is, so it never changes either.
    assert.equal(new Set(s.map((_, i) => JSON.stringify(direct(s, i, cast).sound))).size, 2);
  }
});

test("an intimate scene builds up, peaks and comes to rest", () => {
  const s = chapter("female");
  const paused = withScenePauses(s);
  const [start, peak, rest] = [7, 19, 24];
  const at = (i: number) => direct(s, i, cast);
  assert.ok(heat(s)[start].level < 0.4 && heat(s)[peak].level > 0.7 && heat(s)[rest].after);
  assert.ok(at(peak).speed > at(start).speed * 1.1 && at(peak).gain > at(start).gain && at(start).delivery > 0.2 && at(peak).delivery < -0.2);
  assert.ok(at(rest).speed < at(start).speed && at(rest).gain < at(start).gain);
  const his = chapter("male");
  assert.ok(direct(his, peak, cast).delivery > direct(his, start, cast).delivery * 1.8);
  assert.ok(paused[peak].pauseAfterMs < paused[start].pauseAfterMs && paused[rest].pauseAfterMs > paused[start].pauseAfterMs);
  for (let i = 1; i < s.length - 1; i++) assert.ok(Math.abs(heat(s)[i].level - heat(s)[i - 1].level) < 0.45, "no sudden jumps");
  assert.equal(heat(s)[0].level, 0);
});

test("a scene that is mostly plain storytelling still builds to a real peak", () => {
  const s = Array.from({ length: 40 }, (_, i) => line(i === 26 ? "I moan against his neck." : "His hand finds mine and we stay like that.", i % 9 === 4 ? "male" : "female", "sensual", i));
  const h = heat(s).map((x) => x.level);
  assert.ok(Math.max(...h) >= 0.75 && h.indexOf(Math.max(...h)) === 26);
  assert.ok(h[20] > h[5] && h[39] < 0.2);
  assert.ok(direct(s, 26, cast).gain > direct(s, 2, cast).gain * 1.25);
});

test("near the peak, spoken lines catch their breath without a changed word", () => {
  const s = chapter("female");
  assert.equal(spokenText(s, 17), "“Please… yes… don’t stop!”");
  assert.equal(spokenText(s, 0), s[0].text);
});

test("another person of the same gender gets another voice", () => {
  const s = perform(
    [line("I sit down.", "female", "neutral", 0), line("“Tell me everything,”", "female", "neutral", 1), line("Daya says.", "narrator", "neutral", 1), line("“Not yet,”", "female", "neutral", 2), line("I answer.", "narrator", "neutral", 2)],
    "female",
  );
  assert.deepEqual(voices(s), ["af_heart", "af_bella", "af_heart", "af_heart", "af_heart"]);
});
