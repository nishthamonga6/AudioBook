import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupForm, roots, splitWords, wordAt } from "../lib/words";

test("finds the word under a finger", () => {
  const text = "“Don’t,” she said, half-asleep.";
  assert.equal(wordAt(text, 3), "Don’t");
  assert.equal(wordAt(text, text.indexOf("she") + 1), "she");
  assert.equal(wordAt(text, text.indexOf("asleep")), "half-asleep");
  assert.equal(wordAt("a — b", 3), null);
  assert.equal(splitWords(text).map((p) => p.text).join(""), text, "nothing is lost");
  assert.deepEqual(splitWords(text).filter((p) => p.word).map((p) => p.text), ["Don’t", "she", "said", "half-asleep"]);
});

test("only single words go to the dictionary", () => {
  assert.equal(lookupForm("Mother’s"), "mother");
  assert.equal(lookupForm("Don’t"), "don't");
  for (const bad of ["two words", "", "../../etc", "a".repeat(41), "<b>", 7, null]) assert.equal(lookupForm(bad), null);
});

test("simpler forms are tried", () => {
  assert.ok(roots("running").includes("run"));
  assert.ok(roots("smiling").includes("smile"));
  assert.ok(roots("carries").includes("carry"));
  assert.ok(roots("watches").includes("watch"));
  assert.ok(roots("happily").includes("happy"));
  assert.deepEqual(roots("grass"), []);
});
