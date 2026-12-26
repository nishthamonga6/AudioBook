import assert from "node:assert/strict";
import { test } from "node:test";
import { isHeading, toChapters } from "../lib/parsers/structure";
import { linesToText, stripFurniture } from "../lib/parsers/pdf";
import { rowsToChapters } from "../lib/parsers/table";

test("headings are told apart from sentences and contents rows", () => {
  for (const h of ["Chapter 1", "CHAPTER IV: The Door", "Chapter Twenty-One", "Prologue", "Part Two", "अध्याय 3"]) assert.ok(isHeading(h), h);
  for (const s of ["Part one of the plan was simple.", "Chapter 1 ........ 12", "She read the chapter.", "Book a table for two."]) assert.ok(!isHeading(s), s);
});

test("contents page entries do not become chapters", () => {
  const c = toChapters("Contents\n\nChapter 1\n\nChapter 2\n\nChapter 1\n\nIt began.\n\nChapter 2\n\nIt ended.");
  assert.deepEqual(c, [{ title: "Chapter 1", text: "It began." }, { title: "Chapter 2", text: "It ended." }]);
});

test("long text without headings is cut into parts and loses nothing", () => {
  const text = Array.from({ length: 120 }, (_, i) => `Paragraph ${i} ${"word ".repeat(60).trim()}.`).join("\n\n");
  const c = toChapters(text);
  assert.ok(c.length > 1);
  assert.equal(c.map((x) => x.text).join("\n\n"), text);
});

test("PDF lines are joined back into paragraphs", () => {
  const text = linesToText([["Chapter 1", "The quick brown fox jumped over the extra-", "ordinary dog and ran away from everyone", "at last.", "Another paragraph starts on this line here"], ["and continues on the next page."]]);
  assert.equal(text, "Chapter 1\n\nThe quick brown fox jumped over the extraordinary dog and ran away from everyone at last.\n\nAnother paragraph starts on this line here and continues on the next page.");
});

test("tables with a text column read as a book, others row by row", () => {
  assert.deepEqual(rowsToChapters([["Chapter", "Text"], ["1", "Hello."], ["1", "Again."], ["2", "Bye."]], "S"), [
    { title: "Chapter 1", text: "Hello.\n\nAgain." },
    { title: "Chapter 2", text: "Bye." },
  ]);
  assert.deepEqual(rowsToChapters([["City", "Rain"], ["Pune", "722 mm"]], "Weather"), [{ title: "Weather", text: "City: Pune. Rain: 722 mm." }]);
});

test("running titles and page numbers are removed, chapter headings stay", () => {
  const pages = [1, 2, 3, 4].map((n) => [`Chapter ${n}`, `Text of page ${"abcd"[n - 1]}.`, "The Lighthouse", String(n)]);
  assert.deepEqual(stripFurniture(pages)[2], ["Chapter 3", "Text of page c."]);
});
