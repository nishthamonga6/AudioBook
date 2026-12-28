import assert from "node:assert/strict";
import { test } from "node:test";
import { matchChapters, moveLines, parseStory, storyText } from "../lib/story";

test("chapters start at # or Chapter 2, and no word is lost", () => {
  assert.deepEqual(parseStory("Before it all.\n\n# The station\n\nThe train left.\nNobody saw.\n\nChapter 2\n\nMorning."), [
    { title: "Opening", text: "Before it all." },
    { title: "The station", text: "The train left.\nNobody saw." },
    { title: "Chapter 2", text: "Morning." },
  ]);
  assert.deepEqual(parseStory("One line.\nAnother line."), [{ title: "Full text", text: "One line.\n\nAnother line." }]);
  assert.deepEqual(parseStory("  \n "), []);
  assert.deepEqual(parseStory("# Only a title"), []);
});

test("editing gives back what was written, also for very long chapters", () => {
  const long = Array.from({ length: 700 }, (_, i) => `Sentence ${i} is here to make this chapter long enough.`).join("\n\n");
  for (const text of ["# A\n\nx\n\n# B\n\ny z", "just text\n\nmore", `# Long\n\n${long}\n\n# Short\n\nend`, long]) {
    const chapters = parseStory(text);
    assert.equal(storyText(chapters), text);
    assert.deepEqual(parseStory(storyText(chapters)), chapters);
  }
});

test("an edit finds the chapters again", () => {
  const c = (title: string, text: string) => ({ title, text });
  const before = [c("One", "a"), c("Two", "b"), c("Three", "c")];
  assert.deepEqual(matchChapters(before, [c("Three", "c"), c("One", "a new"), c("Extra", "d"), c("Two!", "b")]), [{ from: 2, same: true }, { from: 0, same: false }, { from: null, same: false }, { from: 1, same: true }]);
  assert.deepEqual(matchChapters([], [c("One", "a")]), [{ from: null, same: false }]);
});

test("notes follow their sentence", () => {
  assert.deepEqual(moveLines([{ line: 0, quote: "a" }, { line: 1, quote: "gone" }, { line: 2, quote: "c" }], ["new", "a", "x", "c"]), [1, 1 + 1, 3]);
  const all = moveLines([{ line: 0, quote: "p" }, { line: 1, quote: "q" }, { line: 2, quote: "r" }], ["z"]);
  assert.equal(new Set(all).size, 3, "never two on one line");
});
