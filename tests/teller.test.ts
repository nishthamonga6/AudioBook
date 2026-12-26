import assert from "node:assert/strict";
import { test } from "node:test";
import { settleQuotes, perform } from "../lib/analysis/scenes";
import { speech } from "../lib/analysis/speech";
import { findTellers } from "../lib/analysis/teller";
import { direct, MEN } from "../lib/player/direction";
import type { Pov, Segment } from "../lib/types";

const line = (text: string, pov: Pov = "narrator", paragraph = 0): Segment => ({ text, pov, mood: "neutral", rate: 1, pauseAfterMs: 200, paragraph });
const filler = "I walk to the window and I look at the street while the rain keeps falling on the old roof. ".repeat(12);
const hers = `${filler} I smooth my dress. My bra strap slips. I kick off my heels.`;
const his = `${filler} I rub my beard. I scratch my stubble. I look down at my beard again.`;

test("chapters with the same name on top share one storyteller", () => {
  const book = [
    { title: "Chapter 1", rawText: `The Rose ${hers}` },
    { title: "Chapter 2", rawText: `The Wolf ${his}` },
    { title: "Chapter 3", rawText: `The Rose ${filler}` },
    { title: "Chapter 4 (1/2)", rawText: `The Wolf ${filler}` },
    { title: "Chapter 4 (2/2)", rawText: filler },
  ];
  assert.deepEqual(findTellers(book).map((t) => t.teller), ["female", "male", "female", "male", "male"]);
});

test("names in the chapter titles work too", () => {
  const book = [["1. Mara", hers], ["2. Cole", his], ["3. Mara", filler], ["4. Cole", filler]].map(([title, rawText]) => ({ title, rawText }));
  assert.deepEqual(findTellers(book).map((t) => t.teller), ["female", "male", "female", "male"]);
});

test("without evidence nothing is claimed, and an outside narrator is recognised", () => {
  const book = [{ title: "Chapter 1", rawText: filler }, { title: "Chapter 2", rawText: "She walked to the old house and he followed her slowly. ".repeat(40) }];
  assert.deepEqual(findTellers(book).map((t) => t.teller), [null, "none"]);
});

test("a long quote stays in one voice to its end", () => {
  const s = [line("“You should have told me before you left the house that night,", "male"), line("because I would have come with you.”"), line("I look away.", "female")];
  assert.deepEqual(speech(s), [true, true, false]);
  const out = perform(s, "female");
  assert.deepEqual(out.map((x) => x.pov), ["male", "male", "female"]);
  const voices = out.map((_, i) => direct(out, i, { narrator: "auto", man: "manly" }).voice);
  assert.equal(voices[0], MEN.manly.voice);
  assert.equal(voices[1], voices[0]);
  assert.notEqual(voices[2], voices[0]);
});

test("the words after a quote decide who said it", () => {
  const who = (quote: string, tag: string, teller: "male" | "female" | "none") => settleQuotes([line(quote, "narrator"), line(tag)], teller)[0].pov;
  assert.equal(who("“Come here,”", "I say to her.", "male"), "male");
  assert.equal(who("“Why?”", "I breathe.", "female"), "female");
  assert.equal(who("“Why?”", "he asks.", "female"), "male");
  assert.equal(who("“Never,”", "she says to him.", "male"), "female");
  assert.equal(who("“Why?”", "I look at him.", "female"), "narrator");
  assert.equal(who("“Why?”", "I say nothing.", "female"), "narrator");
});
