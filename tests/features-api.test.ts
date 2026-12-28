// Talks to a running VoxBook, see person.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chapterIds, openChapter, person, uploadBook, URL_ } from "./person";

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

test("series: grouped, changed only by the owner, and the next part is offered at the end", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const one = await uploadBook(me, "Night Trains, Book 1", [["One", "The wind blows."]]);
  const two = await uploadBook(me, "Something else", [["One", "The wind blows."]]);
  try {
    const at = `/api/books/${two.id}`;
    assert.equal((await other(at, "PATCH", { series: { name: "Night Trains", number: 2 } })).status, 404);
    assert.equal((await me(at, "PATCH", { series: { name: "", number: 2 } })).status, 400);
    assert.equal((await me(at, "PATCH", { series: { name: "x", number: "2" } })).status, 400);
    assert.deepEqual((await me(at, "PATCH", { series: { name: " Night  Trains ", number: 2 } })).body.series, { name: "Night Trains", number: 2 });
    assert.match((await me("/library")).text, /aria-label="Series: Night Trains"/);
    assert.match((await me(`/library/${one.id}`)).text, /\\"next\\":\{\\"title\\":\\"Something else/);
    assert.equal((await me(at, "PATCH", { series: null })).body.series, null);
    assert.doesNotMatch((await me("/library")).text, /aria-label="Series:/);
  } finally {
    for (const { id } of [one, two]) await me(`/api/books/${id}`, "DELETE");
  }
});

test("the picker sees your own books only", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const book = await uploadBook(me, "Picked Privately", [["One", "The wind blows."]]);
  try {
    assert.match((await me("/pick")).text, /Picked Privately/);
    const theirs = (await other("/pick")).text;
    assert.match(theirs, /Dracula/);
    assert.doesNotMatch(theirs, /Picked Privately/);
  } finally {
    await me(`/api/books/${book.id}`, "DELETE");
  }
});

test("bedtime: the place is kept for the owner, and only inside the book", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const book = await uploadBook(me, "Sleepy", [["One", "The wind blows."]]);
  const second = await uploadBook(me, "Awake", [["One", "The wind blows."]]);
  try {
    const asleep = { chapterId: book.chapters[0], seconds: 12 };
    const at = `/api/books/${book.id}`;
    assert.equal((await other(at, "PATCH", { asleep })).status, 404);
    assert.equal((await me(at, "PATCH", { asleep: { ...asleep, chapterId: second.chapters[0] } })).status, 400);
    assert.equal((await me(at, "PATCH", { asleep: { ...asleep, seconds: -1 } })).status, 400);
    assert.equal((await me(at, "PATCH", { asleep })).status, 200);
    assert.match((await me(`/library/${book.id}`)).text, /\\"asleep\\":\{\\"chapterId\\":\\"[a-f0-9]{24}\\",\\"seconds\\":12/);
    assert.equal((await me(at, "PATCH", { asleep: null })).status, 200);
    assert.match((await me(`/library/${book.id}`)).text, /\\"asleep\\":null/);
  } finally {
    for (const { id } of [book, second]) await me(`/api/books/${id}`, "DELETE");
  }
});

test("stories: private, editable, and unchanged chapters keep what belongs to them", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const first = "“Where were you?” asked Nora. “At home,” said Daniel. “I waited,” said Nora. “I know,” said Daniel.";
  const made = await me("/api/stories", "POST", { title: "The Station", text: `# One\n\n${first}\n\n# Two\n\nThe wind blows.`, ownWork: true });
  assert.equal(made.status, 201, made.text);
  const book = made.body.id;
  const at = `/api/stories/${book}`;
  try {
    const [one, two] = await chapterIds(me, book);
    await openChapter(me, one);
    await openChapter(me, two);
    await me("/api/marks", "PUT", { chapterId: two, line: 0, note: "keep me" });
    await me("/api/marks", "PUT", { chapterId: one, line: 0, note: "first" });
    await me(`/api/chapters/${two}`, "PATCH", { isCompleted: true });
    await me("/api/voices", "PATCH", { bookId: book, person: { name: "Nora", voice: "af_nova" } });
    // One changes, a new chapter comes in between, Two moves on
    const text = `# One\n\nIt rained. ${first}\n\n# Middle\n\nNew words.\n\n# Two\n\nThe wind blows.`;
    assert.equal((await me(at, "PUT", { title: "The Station", text })).status, 200);
    const now = await chapterIds(me, book);
    assert.deepEqual([now.length, now[0], now[2]], [3, one, two]);
    assert.match((await openChapter(me, one)).body.rawText, /^It rained/);
    const notes = (await me(`/api/marks?book=${book}`)).body.marks;
    assert.deepEqual(notes.map((m: { note: string; chapterNumber: number }) => [m.note, m.chapterNumber]).sort(), [["first", 1], ["keep me", 3]]);
    assert.equal((await me(`/api/voices?book=${book}`)).body.cast.people.Nora, "af_nova");
    assert.match((await me(`/write?book=${book}`)).text, /It rained/);
    // Only the owner, only stories, only real input
    assert.equal((await other(at, "PUT", { title: "x", text: "y" })).status, 404);
    assert.equal((await other(`/write?book=${book}`)).status, 404);
    assert.equal((await other(`/library/${book}`)).status, 404);
    assert.equal((await openChapter(other, one)).status, 404);
    assert.equal((await me("/api/stories", "POST", { title: "", text: "y" })).status, 400);
    assert.equal((await me("/api/stories", "POST", { title: "x", text: "  " })).status, 400);
    assert.equal((await fetch(`${URL_}/api/stories`, { method: "POST", body: "{}" })).status, 401);
    const upload = await uploadBook(me, "File", [["One", "The wind blows."]]);
    assert.equal((await me(`/api/stories/${upload.id}`, "PUT", { title: "x", text: "y" })).status, 403);
    await me(`/api/books/${upload.id}`, "DELETE");
  } finally {
    await me(`/api/books/${book}`, "DELETE");
  }
});

test("the story so far: finished chapters only, owner only, and no text leaves without a yes", { skip }, async () => {
  const [me, other] = [await person(), await person()];
  const talk = (a: string, b: string) => `“Where were you?” asked ${a}. “At home,” said ${b}. “I waited,” said ${a}. “I know,” said ${b}.`;
  const book = await uploadBook(me, "Two parts", [["One", talk("Nora", "Daniel")], ["Two", talk("Nora", "Zelda")]]);
  const at = `/api/books/${book.id}/smart`;
  try {
    assert.equal((await me(at)).body.chapters, 0);
    assert.equal((await me(at, "POST", { kind: "recap" })).body.code, "nothing");
    await me(`/api/chapters/${book.chapters[0]}`, "PATCH", { isCompleted: true });
    const info = (await me(at)).body;
    assert.equal(info.chapters, 1);
    assert.equal(info.allowed, false, "nobody has said yes yet");
    assert.deepEqual(info.map.people.map((p: { name: string }) => p.name).sort(), ["Daniel", "Nora"], "Zelda comes later and is not given away");
    assert.deepEqual([info.map.links[0].a, info.map.links[0].b], ["Daniel", "Nora"]);
    const refused = await me(at, "POST", { kind: "recap" });
    assert.ok(["ask_first", "no_key"].includes(refused.body.code));
    assert.equal((await me(at, "POST", { kind: "ask", question: " " })).status, 400);
    assert.equal((await me(at, "POST", { kind: "ask", question: "x".repeat(301) })).status, 400);
    assert.equal((await me(at, "POST", { kind: "everything" })).status, 400);
    const voice = await me(`/api/synthesize?chapterId=${book.chapters[0]}&segment=0&v=1`);
    assert.ok([403, 501].includes(voice.status), "no text to a voice company either");
    assert.notEqual((await openChapter(me, book.chapters[0])).body.source, "llm");
    assert.equal((await other(at)).status, 404);
    assert.equal((await other(at, "POST", { kind: "recap" })).status, 404);
    assert.equal((await fetch(URL_ + at)).status, 401);
    await me("/api/account", "PATCH", { aiConsent: false });
  } finally {
    await me(`/api/books/${book.id}`, "DELETE");
  }
});

test("listening together: free books and own stories only, the host leads, a closed room is closed", { skip }, async () => {
  const [host, guest] = [await person(), await person()];
  const upload = await uploadBook(host, "Private upload", [["One", "The wind blows."]]);
  const story = (await host("/api/stories", "POST", { title: "Mine", text: "# One\n\nThe wind blows.\n\n# Two\n\nThey were thirty. She was naked, moaning softly.", ownWork: true })).body.id;
  const borrowed = (await host("/api/stories", "POST", { title: "Not mine", text: "The wind blows." })).body.id;
  try {
    const [one, two] = await chapterIds(host, story);
    const [other] = await chapterIds(host, borrowed);
    const open = (bookId: string, chapterId: string, call = host) => call("/api/rooms", "POST", { bookId, chapterId });
    assert.equal((await open(upload.id, upload.chapters[0])).body.code, "private", "uploads stay private");
    assert.equal((await open(borrowed, other)).status, 403, "a pasted story that is not their own");
    assert.equal((await open(story, one, guest)).status, 404, "somebody else's book");
    assert.equal((await open(story, upload.chapters[0])).status, 400);
    const { code } = (await open(story, one)).body;
    assert.match(code, /^[\w-]{22}$/);
    const at = `/api/rooms/${code}`;
    // Joining
    assert.equal((await fetch(URL_ + at)).status, 401);
    assert.equal((await fetch(`${URL_}/together/${code}`, { redirect: "manual" })).headers.get("location")?.endsWith(`/auth?next=/together/${code}`), true, "the invitation survives signing up");
    assert.equal((await guest(at, "POST", { emoji: "🔥" })).status, 403, "join first");
    const joined = (await guest(at)).body;
    assert.deepEqual(joined.people.map((p: { host: boolean; me: boolean }) => [p.host, p.me]).sort(), [[false, true], [true, false]]);
    assert.doesNotMatch(JSON.stringify(joined), /userId|email|@/);
    // Text and position
    assert.equal((await guest(`${at}/chapter?id=${one}`)).body.code, "wait", "not before the host has opened it");
    await openChapter(host, one);
    assert.equal((await guest(`${at}/chapter?id=${one}`)).body.segments[0].text, "The wind blows.");
    assert.equal((await guest(`${at}/chapter?id=${upload.chapters[0]}`)).status, 404, "no other book of the host");
    assert.equal((await openChapter(guest, one)).status, 404, "nothing outside the room");
    assert.equal((await guest(`/library/${story}`)).status, 404);
    const position = { chapterId: one, line: 0, fraction: 0.5, playing: true };
    assert.equal((await guest(at, "POST", { position })).status, 403);
    assert.equal((await host(at, "POST", { position })).status, 200);
    assert.equal((await host(at, "POST", { position: { ...position, chapterId: upload.chapters[0] } })).status, 404);
    assert.equal((await host(at, "POST", { position: { ...position, line: -1 } })).status, 400);
    const now = (await guest(at)).body;
    assert.deepEqual(now.position, position);
    assert.ok(now.age < 5000);
    // Mature text asks every listener for themselves
    await host("/api/account", "PATCH", { mature: true });
    await openChapter(host, two);
    const asked = (await guest(`${at}/chapter?id=${two}`)).body;
    assert.deepEqual([asked.ask, asked.segments], [true, []]);
    // Recordings
    await host(`/api/chapters/${one}/audio?make=testtest1&index=0`, "POST", new Uint8Array(4000));
    assert.equal((await host(`/api/chapters/${one}/audio`, "PUT", { make: "testtest1", size: 4000, seconds: 5, cues: [0], made: "2-manly" })).status, 200);
    assert.equal((await guest(`${at}/audio?chapter=${one}&make=testtest1&index=0`)).text.length > 0, true);
    assert.equal((await guest(`/api/chapters/${one}/audio?make=testtest1&index=0`)).status, 404);
    // Emoji
    assert.equal((await guest(at, "POST", { emoji: "🔥" })).body.reactions.length, 1);
    assert.equal((await guest(at, "POST", { emoji: "<b>" })).status, 400);
    assert.equal((await host(at, "POST", { position })).body.reactions[0].emoji, "🔥");
    // Leaving and closing
    await guest(at, "POST", { leave: true });
    assert.equal((await host(at, "POST", { position })).body.people.length, 1);
    assert.equal((await guest(at, "DELETE")).status, 403);
    await host(`/api/stories/${story}`, "PUT", { title: "Mine", text: "# One\n\nThe wind blows.", ownWork: false });
    assert.equal((await guest(at)).status, 404, "no longer their own work: no longer shared");
    await host(`/api/stories/${story}`, "PUT", { title: "Mine", text: "# One\n\nThe wind blows.", ownWork: true });
    assert.equal((await guest(at)).status, 200);
    assert.equal((await host(at, "DELETE")).status, 200);
    for (const path of [at, `${at}/chapter?id=${one}`, `${at}/audio?chapter=${one}&make=testtest1&index=0`]) assert.equal((await guest(path)).status, 404, path);
    assert.match((await guest(`/together/${code}`)).text, /This room is closed/);
  } finally {
    for (const id of [upload.id, story, borrowed]) await host(`/api/books/${id}`, "DELETE");
  }
});
