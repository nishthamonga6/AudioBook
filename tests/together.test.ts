import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPosition, follow, isCode, mayShare, safeNext } from "../lib/together";

test("only free books and stories of one's own can be shared", () => {
  assert.ok(mayShare({ fileType: "discover", freeId: "alice" }));
  assert.ok(mayShare({ fileType: "story", ownWork: true }));
  for (const no of [{ fileType: "pdf" }, { fileType: "docx", ownWork: true }, { fileType: "pdf", freeId: "alice" }, { fileType: "discover" }, { fileType: "story" }, { fileType: "story", ownWork: null }, {}]) assert.ok(!mayShare(no), JSON.stringify(no));
});

test("guests follow, but are not pulled around for a second", () => {
  const host = { seconds: 100, playing: true, age: 1000 };
  assert.deepEqual(follow({ seconds: 99, playing: true }, host, 3), { play: true, seek: null });
  assert.deepEqual(follow({ seconds: 80, playing: true }, host, 3), { play: true, seek: 101 });
  assert.deepEqual(follow({ seconds: 0, playing: false }, host, 3), { play: true, seek: 101 });
  assert.deepEqual(follow({ seconds: 104, playing: true }, { ...host, playing: false }, 7), { play: false, seek: 100 });
  assert.deepEqual(follow({ seconds: 100, playing: false }, { ...host, playing: false }, 7), { play: false, seek: null });
  assert.deepEqual(follow({ seconds: 116, playing: true }, { ...host, age: 16_000 }, 3), { play: false, seek: null }, "the host is away: wait");
});

test("odd input is turned down", () => {
  const good = { chapterId: "a".repeat(24), line: 3, fraction: 0.5, playing: true };
  assert.deepEqual(cleanPosition({ ...good, extra: 1 }), good);
  for (const bad of [null, {}, { ...good, line: 1.5 }, { ...good, line: -1 }, { ...good, fraction: 2 }, { ...good, fraction: NaN }, { ...good, playing: "yes" }, { ...good, chapterId: { $ne: 1 } }]) assert.equal(cleanPosition(bad), null);
  assert.ok(isCode("abcdefghijklmnopqrstu_"));
  for (const bad of ["short", { $gt: "" }, "a".repeat(23), "../../etc/passwd/aaaaaa"]) assert.ok(!isCode(bad));
  assert.equal(safeNext("/together/abcdefghijklmnopqrstu_"), "/together/abcdefghijklmnopqrstu_");
  for (const bad of ["https://evil.example", "//evil.example", "/library", "/together/abcdefghijklmnopqrstu_/../../x", null]) assert.equal(safeNext(bad), null);
});
