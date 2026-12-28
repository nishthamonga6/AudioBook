// Talks to a running VoxBook, see person.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openChapter, person, uploadBook, URL_ } from "./person";

const skip = !URL_ && "set VOXBOOK_URL";

test("words: looked up, saved with their sentence, private", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const book = await uploadBook(me, "Coats", [["One", "He buttoned his waistcoat. The lamps were burning."]]);
  try {
    await openChapter(me, book.chapters[0]);
    const found = (await me("/api/dictionary?word=lamps")).body;
    assert.ok(found.meanings.length && found.savedId === null);
    assert.equal((await me("/api/dictionary?word=qqzzxv")).status, 404);
    assert.equal((await me("/api/dictionary?word=two%20words")).status, 400);
    const saved = await me("/api/words", "POST", { word: "waistcoat", chapterId: book.chapters[0], line: 0 });
    assert.equal(saved.status, 201);
    assert.equal((await me("/api/words", "POST", { word: "waistcoat", chapterId: book.chapters[0], line: 99 })).status, 400);
    const [word] = (await me("/api/words")).body.words;
    assert.deepEqual([word.word, word.from.quote, word.from.title], ["waistcoat", "He buttoned his waistcoat. The lamps were burning.", "Coats"]);
    assert.equal((await me("/api/dictionary?word=waistcoat")).body.savedId, word.id);
    // Private
    assert.equal((await fetch(`${URL_}/api/words`)).status, 401);
    assert.equal((await fetch(`${URL_}/api/dictionary?word=lamp`)).status, 401);
    assert.deepEqual((await other("/api/words")).body.words, []);
    assert.equal((await other("/api/words", "POST", { word: "lamp", chapterId: book.chapters[0], line: 0 })).status, 404);
    assert.equal((await other("/api/words", "DELETE", { id: word.id })).status, 404);
  } finally {
    await me(`/api/books/${book.id}`, "DELETE");
  }
  const [left] = (await me("/api/words")).body.words;
  assert.deepEqual([left.word, left.from], ["waistcoat", undefined], "the word stays, the sentence goes with the book");
  assert.equal((await me("/api/words", "DELETE", { id: left.id })).status, 200);
});
