import assert from "node:assert/strict";
import { test } from "node:test";
import { byChapter, isBlank, toMarkdown, type MarkData } from "../lib/marks";

const mark = (chapterNumber: number, line: number, more: Partial<MarkData> = {}): MarkData => ({
  chapterId: `c${chapterNumber}`, chapterNumber, chapterTitle: `Chapter ${chapterNumber}`, line, quote: `Line ${line}.`, bookmarked: false, color: null, note: "", ...more,
});

test("notes come out in reading order, whatever order they were made in", () => {
  const groups = byChapter([mark(10, 1), mark(2, 30), mark(2, 4)]);
  assert.deepEqual(groups.map((g) => [g.title, g.marks.map((m) => m.line)]), [["Chapter 2", [4, 30]], ["Chapter 10", [1]]]);
});

test("the Markdown file keeps the book's words as they are", () => {
  const md = toMarkdown("Salt & *Honey*", [mark(1, 2, { quote: "She said *no* to [him].", color: "pink", bookmarked: true, note: "Remember this\nfor later" }), mark(1, 5, { bookmarked: true })], "December 28, 2026");
  assert.equal(md, "# Salt & \\*Honey\\*\n\n2 notes from VoxBook, December 28, 2026\n\n## Chapter 1\n\n> She said \\*no\\* to \\[him\\].\n\n*Bookmark, Pink highlight*\n\n**Note:** Remember this\nfor later\n\n> Line 5.\n\n*Bookmark*\n");
});

test("a mark with nothing left on it is blank", () => {
  assert.ok(isBlank({ bookmarked: false, color: null, note: "  " }));
  assert.ok(!isBlank({ bookmarked: false, color: "blue", note: "" }));
});
