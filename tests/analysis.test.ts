import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeLabels, topMoods } from "../lib/analysis";
import { analyzeWithRules, needsCarefulCheck, sexualisesMinors } from "../lib/analysis/rules";
import { toUnits } from "../lib/analysis/units";
import { buildTimeline, locate } from "../lib/timeline";
import type { Mood } from "../lib/types";

const STORY = `Mara opened the door. She was late. “Is anyone here?” she asked.

“Only me,” said Tom. He lit a candle.

“You scared me.”

“I did not mean to.”

The so-called "Queen" of the harbour slept on.`;
const run = (t: string) => analyzeWithRules(toUnits(t));

test("no word is lost or changed", () => {
  const flat = (s: string) => s.replace(/\s+/g, "");
  assert.equal(flat(run(STORY).map((s) => s.text).join("")), flat(STORY));
});

test("speakers come from tags, then from taking turns", () => {
  const spoken = run(STORY).filter((s) => /^“/.test(s.text)).map((s) => s.pov);
  assert.deepEqual(spoken, ["female", "male", "female", "male"]);
  assert.equal(run(STORY).at(-1)!.pov, "narrator");
});

test("moods, rates and pauses stay in range", () => {
  const s = run("Footsteps creaked in the darkness behind the door. She froze.\n\n“I love you, darling,” he said, and kissed her.");
  assert.equal(s[0].mood, "suspense");
  assert.equal(s.at(-1)!.mood, "romantic");
  for (const x of s) assert.ok(x.rate >= 0.8 && x.rate <= 1.15 && x.pauseAfterMs >= 0 && x.pauseAfterMs <= 3000);
});

test("bad AI labels are clamped or ignored", () => {
  const base = run("Hello there. ".repeat(30));
  const out = mergeLabels(base, [
    { i: 0, pov: "robot" as never, mood: "dramatic", rate: 9, pauseAfterMs: -5 },
    { i: 999, pov: "male", mood: "neutral", rate: 1, pauseAfterMs: 0 },
  ]);
  assert.equal(out.length, base.length);
  assert.deepEqual([out[0].pov, out[0].mood, out[0].rate, out[0].pauseAfterMs], ["narrator", "dramatic", 1.15, 0]);
  assert.equal(out[0].text, base[0].text);
});

test("long sentences are kept short enough for system voices", () => {
  for (const u of toUnits("word, ".repeat(400))) assert.ok(u.text.length <= 262);
});

test("a chapter mixing sexual content with a minor is blocked, others are not", () => {
  assert.ok(sexualisesMinors("The sixteen year old was naked. There was moaning."));
  assert.ok(!sexualisesMinors("They were both thirty. She was naked, moaning softly."));
  assert.ok(!sexualisesMinors("The child laughed and ran to school."));
  const adult = "She was naked, moaning. They were both thirty.";
  const far = "The rain kept falling on the old roof. ".repeat(20);
  for (const s of ["I waited fifteen seconds.", "I stomped my feet like a child.", "He was ten years older."]) {
    assert.ok(!sexualisesMinors(`${s} ${adult}`), s);
  }
  assert.ok(!sexualisesMinors(`My father left when I was ten years old. ${far} ${adult}`));
  assert.ok(!sexualisesMinors(`Warning: children die in this book. ${far} ${adult}`));
  assert.ok(!sexualisesMinors(`“Be a good little girl,” he told his wife. ${adult}`));
  assert.ok(!sexualisesMinors(`The case was seventy-five years old. ${adult}`));
  assert.ok(!sexualisesMinors(`They rescued the children from a sex trafficking ring. ${far} ${adult}`));
  // Real cases stay blocked, near or far.
  assert.ok(sexualisesMinors("The little girl was naked. He was moaning."));
  assert.ok(sexualisesMinors(`The fourteen-year-old smiled. ${far} She was naked, moaning.`));
  assert.ok(sexualisesMinors(`She was sixteen. ${far} She was naked, moaning.`));
  assert.ok(sexualisesMinors(`He's only fifteen, and still. ${far} He was naked, moaning.`));
  assert.ok(sexualisesMinors("The schoolgirl was naked, moaning."));
});

test("a position on the timeline maps to a segment and back", () => {
  const s = run(STORY);
  const t = buildTimeline(s);
  for (let sec = 0; sec < t.total; sec += 0.7) {
    const { index, fraction } = locate(t, sec);
    const back = t.starts[index] + t.speech[index] * fraction;
    assert.ok(back >= sec - 0.1 && back - sec < 1.5, `${sec} came back as ${back}`);
  }
  assert.equal(locate(t, 1e9).index, s.length - 1);
});

test("book tags are the strongest moods", () => {
  const seg = (mood: Mood, n: number) => ({ text: "x".repeat(n), mood, pov: "narrator" as const, rate: 1, pauseAfterMs: 0, paragraph: 0 });
  assert.deepEqual(topMoods([seg("neutral", 50), seg("suspense", 20), seg("romantic", 30)]), ["romantic", "suspense"]);
  assert.deepEqual(topMoods([seg("neutral", 9)]), ["neutral"]);
});

test("only chapters with young people around sexual content wait for the AI", () => {
  const far = "The rain kept falling on the old roof. ".repeat(60);
  const adult = "She was naked, moaning. They were both thirty.";
  assert.ok(!needsCarefulCheck(adult));
  assert.ok(!needsCarefulCheck(`The kids played in the yard. ${far} ${adult}`));
  assert.ok(needsCarefulCheck(`The kids slept next door. ${adult}`));
  assert.ok(needsCarefulCheck(`She turned sixteen. ${far} ${adult}`));
});
