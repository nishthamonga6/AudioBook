import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeWithRules } from "../lib/analysis/rules";
import { toUnits } from "../lib/analysis/units";
import { direct, mannerOf, MEN, withScenePauses, type ManVoice, type NarratorVoice } from "../lib/player/direction";

const cast = (narrator: NarratorVoice, man: ManVoice = "manly") => ({ narrator, man });
const read = (t: string) => analyzeWithRules(toUnits(t));

test("the tag decides how a line is spoken", () => {
  const s = read("“Come closer to me,” she whispered.\n\n“Get out of here!” he shouted.");
  assert.equal(mannerOf(s, 0), "soft");
  assert.equal(mannerOf(s, 2), "loud");
  const [soft, loud] = [direct(s, 0, cast("female")), direct(s, 2, cast("female"))];
  assert.ok(soft.gain < loud.gain && soft.speed < loud.speed);
  assert.equal(soft.toward, "af_nicole");
  assert.equal(loud.toward, "bm_fable");
  assert.equal(loud.breath, "am_fenrir");
});

test("feeling changes the delivery, not the person", () => {
  const plain = direct(read("The town was built in stone."), 0, cast("female"));
  const close = direct(read("Her lips brushed bare skin, breathless with desire."), 0, cast("female"));
  assert.equal(plain.voice, close.voice);
  assert.equal(plain.toward, undefined);
  assert.ok(close.timbre > 0 && close.timbre <= 0.5 && close.speed < 0.86 && close.speed < plain.speed);
});

test("narrator, female and male are three different voices", () => {
  const s = read("The rain fell over town.\n\n“I am home now,” she said.\n\n“You are very late,” he said.");
  const voices = (n: "female" | "male") => [0, 1, 3].map((i) => direct(s, i, cast(n)).voice);
  assert.equal(new Set(voices("female")).size, 3);
  // A male narrator is the hero telling his own chapter, so he shares his voice.
  assert.equal(voices("male")[0], voices("male")[2]);
});

test("love scenes are slow, breathy and not flattened", () => {
  const s = read("He loved her with his whole heart, and she kissed him.");
  assert.equal(s[0].mood, "romantic");
  for (const n of ["female", "male"] as const) {
    const d = direct(s, 0, cast(n));
    assert.ok(d.speed <= 0.76 && d.gain <= 0.75 && (n === "male" ? d.delivery > 0.3 && d.delivery < 0.6 : d.timbre > 0.2 && d.delivery <= 0), n);
  }
  assert.ok(withScenePauses(s)[0].pauseAfterMs >= 1400);
  const plain = read("The town was built in stone.");
  assert.deepEqual(withScenePauses(plain), plain);
});

test("his voice follows the choice, and stays clean in every mood", () => {
  const strong = read("“You will answer for this today,” he said.");
  const tender = read("“I love you, darling, with my whole heart,” he said.");
  for (const man of Object.keys(MEN) as ManVoice[]) {
    const [a, b] = [direct(strong, 0, cast("female", man)), direct(tender, 0, cast("female", man))];
    assert.equal(a.voice, MEN[man].voice);
    // Only depth and chest tone: a growl effect was heard as scratching.
    for (const d of [a, b]) assert.ok(Object.keys(d.sound ?? {}).every((k) => k === "pitch" || k === "bass"));
  }
  assert.equal(direct(read("“You will answer for this today,” she said."), 0, cast("male")).sound, undefined);
});

test("sensual scenes are slower than normal but do not drag", () => {
  const s = read("His lips moved over her bare skin and she moaned, breathless with desire.");
  assert.equal(s[0].mood, "sensual");
  for (const n of ["female", "male"] as const) {
    const { speed } = direct(s, 0, cast(n));
    assert.ok(speed >= 0.76 && speed <= 0.86, `${n} ${speed}`);
  }
  assert.ok(withScenePauses(s)[0].pauseAfterMs <= 700);
});
