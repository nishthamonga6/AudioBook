import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { sexualisesMinors } from "../lib/analysis/rules";
import { FREE_BOOKS, freeBook, minutesOf, sizeOf, sourceOf } from "../lib/discover";
import { MOODS, type ParsedChapter } from "../lib/types";

const chapters = (id: string) => JSON.parse(gunzipSync(readFileSync(`data/discover/${id}.json.gz`)).toString()) as ParsedChapter[];

test("twelve free books, each with a source, a mood and no copyright left", () => {
  assert.equal(FREE_BOOKS.length, 12);
  assert.equal(new Set(FREE_BOOKS.map((b) => b.id)).size, 12);
  for (const b of FREE_BOOKS) {
    assert.ok(b.year < 1930 && MOODS.includes(b.mood) && b.author && b.about, b.id);
    assert.match(sourceOf(b), /^https:\/\/www\.gutenberg\.org\/ebooks\/\d+$/);
  }
  assert.equal(freeBook("nope"), undefined);
});

test("every free book is whole, clean and plays from the first to the last chapter", () => {
  for (const b of FREE_BOOKS) {
    const list = chapters(b.id);
    assert.equal(list.length, sizeOf(b.id).chapters);
    assert.ok(minutesOf(b.id) > 60, b.id);
    assert.equal(new Set(list.map((c) => c.title)).size, list.length, `${b.id}: every chapter has its own title`);
    for (const c of list) {
      assert.ok(c.text.length > 500 && c.text.length < 40_000, `${b.id} ${c.title} ${c.text.length}`);
      assert.doesNotMatch(c.text, /Project Gutenberg|\[Illustration|_|GROSSET|CHISWICK/, `${b.id} ${c.title}`);
      assert.ok(!sexualisesMinors(c.text), `${b.id} ${c.title}`);
    }
  }
  assert.match(chapters("pride")[0].text, /^It is a truth universally acknowledged/);
  assert.match(chapters("screw")[0].text, /^The story had held us/);
});
