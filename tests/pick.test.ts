import assert from "node:assert/strict";
import { test } from "node:test";
import { fit, pickBook, type Candidate } from "../lib/pick";

const book = (key: string, more: Partial<Candidate> = {}): Candidate => ({ key, title: key, moods: ["suspense"], from: "library", started: false, left: [10, 10, 10, 10].map((minutes, i) => ({ number: i + 1, minutes })), ...more });

test("whole chapters that fit the time", () => {
  assert.deepEqual(fit(book("a").left, 30), { first: 1, last: 3, minutes: 30, partly: false });
  assert.deepEqual(fit(book("a").left, 60), { first: 1, last: 4, minutes: 40, partly: false });
  assert.deepEqual(fit([{ number: 5, minutes: 50 }], 15), { first: 5, last: 5, minutes: 50, partly: true });
});

test("a started book comes first, then the library, then Discover, and only the right mood", () => {
  const list = [book("free", { from: "discover" }), book("own"), book("started", { started: true }), book("sad", { moods: ["dramatic"], started: true })];
  const order: string[] = [];
  for (let next = pickBook(list, "suspense", 30); next; next = pickBook(list, "suspense", 30, order)) order.push(next.book.key);
  assert.deepEqual(order, ["started", "own", "free"]);
  assert.equal(pickBook(list, "romantic", 30), null);
});

test("finished books are never suggested, and a chapter that fits beats one that does not", () => {
  assert.equal(pickBook([book("done", { left: [] })], "suspense", 15), null);
  const long = book("a-long", { left: [{ number: 1, minutes: 90 }] });
  assert.equal(pickBook([long, book("fits")], "suspense", 15)!.book.key, "fits");
});
