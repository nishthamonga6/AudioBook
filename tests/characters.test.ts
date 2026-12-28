import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { findCharacters, nameSpeakers } from "../lib/analysis/characters";
import { analyzeWithRules } from "../lib/analysis/rules";
import { toUnits } from "../lib/analysis/units";
import { castPeople, fullCast, madeWith, personColor } from "../lib/player/cast";
import { direct } from "../lib/player/direction";

const text = `“Where were you?” asked Nora.

“I was at the station,” said Daniel. “The train was late.”

“You could have called,” Nora said.

“I know,” said Daniel.

The rain went on all night. It did not stop.

The street was empty now. Nothing moved.

A door closed somewhere below. The lamp went out.

Then there was a voice in the dark.

“Who is there?”`;
const cast = fullCast({});
const { characters, speakers } = findCharacters([text, "Nobody says a word here."]);
const people = Object.fromEntries(castPeople(characters, cast, false).map((p) => [p.name, p.voice]));
const lines = nameSpeakers(analyzeWithRules(toUnits(text)), characters, false);
const sayer = (part: string) => lines.find((l) => l.text.includes(part))!.speaker;

test("finds who speaks, in which chapter", () => {
  assert.deepEqual(characters.map((c) => [c.name, c.gender]).sort(), [["Daniel", "male"], ["Nora", "female"]]);
  assert.deepEqual([speakers[0].sort(), speakers[1]], [["Daniel", "Nora"], []]);
});

test("each quote goes to its speaker, and unclear ones to the narrator", () => {
  assert.equal(sayer("Where were you"), "Nora");
  assert.equal(sayer("at the station"), "Daniel");
  assert.equal(sayer("train was late"), "Daniel", "the same person carries on after the tag");
  assert.equal(sayer("The rain went on"), undefined);
  const unclear = lines.find((l) => l.text.includes("Who is there"))!;
  assert.deepEqual([unclear.speaker, unclear.pov], [undefined, "narrator"]);
});

test("the character's own voice reads the quote, the narrator reads the rest", () => {
  const full = { ...cast, people };
  const at = (part: string) => direct(lines, lines.findIndex((l) => l.text.includes(part)), full).voice;
  assert.equal(at("Where were you"), people.Nora);
  assert.equal(at("at the station"), people.Daniel);
  assert.equal(at("Who is there"), at("The rain went on"));
  assert.equal(new Set([people.Nora, people.Daniel, at("The rain went on")]).size, 3, "three people, three voices");
});

test("only chapters where somebody speaks become outdated when their voice changes", () => {
  const before = { ...cast, people };
  const after = { ...cast, people: { ...people, Nora: "af_nova" } };
  assert.notEqual(madeWith(before, ["Nora"]), madeWith(after, ["Nora"]));
  assert.equal(madeWith(before, ["Daniel"]), madeWith(after, ["Daniel"]));
  assert.notEqual(madeWith(cast), madeWith(before, []), "switching full cast on counts as a change");
  assert.equal(madeWith(cast), "3-manly", "a book without named voices has no extra tag");
  assert.match(madeWith(after, ["Nora", "Daniel"]), /^[\w-]{1,80}$/, "the server accepts it");
});

test("a real book: its people are found and every line keeps its text", () => {
  const book = JSON.parse(gunzipSync(readFileSync("data/discover/alice.json.gz")).toString()) as { text: string }[];
  const found = findCharacters(book.map((c) => c.text)).characters;
  assert.ok(found.some((c) => c.name.includes("Alice") && c.gender === "female"));
  const plain = analyzeWithRules(toUnits(book[6].text));
  assert.deepEqual(nameSpeakers(plain, found, false).map((l) => l.text), plain.map((l) => l.text));
});

test("ten characters, ten colours", () => assert.equal(new Set(Array.from({ length: 10 }, (_, i) => personColor(i))).size, 10));
