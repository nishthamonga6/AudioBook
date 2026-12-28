import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSeries, groupSeries, guessSeries, nextPart, seriesOf } from "../lib/series";

test("reads a series out of a title, and never sees one that is not there", () => {
  assert.deepEqual(guessSeries("Twisted Games (Twisted, Book 2)"), { name: "Twisted", number: 2 });
  assert.deepEqual(guessSeries("Twisted Games (Twisted #2)"), { name: "Twisted", number: 2 });
  assert.deepEqual(guessSeries("The Two Towers: Part Two of The Lord of the Rings"), { name: "The Lord of the Rings", number: 2 });
  assert.deepEqual(guessSeries("Night Trains Book 3: The Tunnel"), { name: "Night Trains", number: 3 });
  assert.deepEqual(guessSeries("Night_Trains_Vol._4"), { name: "Night Trains", number: 4 });
  for (const title of ["Catch-22", "1984", "Fahrenheit 451", "The Book Thief", "The Jungle Book", "A Book of One Hundred Tales", "Apart from You", "Partners"]) assert.equal(guessSeries(title), null, title);
});

const book = (id: string, name: string | null, number = 1) => ({ id, title: id, series: name ? { name, number } : null });
test("groups books in order, and one book alone is no group", () => {
  const { groups, loose } = groupSeries([book("c", "Trains", 3), book("x", null), book("a", "The Trains Series", 1), book("solo", "Solo")]);
  assert.deepEqual(groups.map((g) => g.books.map((b) => b.id)), [["a", "c"]]);
  assert.deepEqual(loose.map((b) => b.id), ["x", "solo"]);
});

test("the next part comes from the library, or from Discover", () => {
  const list = [book("a", "Trains", 1), book("c", "trains", 3), book("b", "Trains", 2)];
  assert.deepEqual(nextPart(list[0], list), { title: "b", series: { name: "Trains", number: 2 }, bookId: "b" });
  assert.equal(nextPart(list[1], list), null);
  assert.equal(nextPart(book("x", null), list), null);
  const alice = { ...book("a1", "Alice", 1), freeId: "alice" };
  assert.deepEqual(nextPart(alice, [alice]), { title: "Through the Looking-Glass", series: { name: "Alice", number: 2 }, freeId: "looking-glass" });
  const glass = { ...book("a2", "Alice", 2), freeId: "looking-glass" };
  assert.equal((nextPart(alice, [alice, glass]) as { bookId: string }).bookId, "a2");
});

test("the reader's choice wins over the guess", () => {
  assert.deepEqual(seriesOf({ title: "X (Y, Book 2)" }), { name: "Y", number: 2 });
  assert.equal(seriesOf({ title: "X (Y, Book 2)", series: { name: "", number: 0 } }), null);
  assert.deepEqual(seriesOf({ title: "anything", freeId: "alice" }), { name: "Alice", number: 1 });
  assert.deepEqual(cleanSeries({ name: " A  b ", number: 1.5 }), { name: "A b", number: 1.5 });
  for (const bad of [null, {}, { name: "a" }, { name: "a", number: -1 }, { name: "a", number: NaN }, { name: "a".repeat(101), number: 1 }]) assert.equal(cleanSeries(bad), null);
});
