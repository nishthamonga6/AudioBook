// Talks to a running VoxBook: VOXBOOK_URL=http://localhost:3000 npm test. Use a local one, because it makes accounts.
import assert from "node:assert/strict";
import { test } from "node:test";

const URL_ = process.env.VOXBOOK_URL;
const json = { "content-type": "application/json" };

async function person() {
  const res = await fetch(`${URL_}/api/auth/signup`, { method: "POST", headers: { ...json, "x-forwarded-for": crypto.randomUUID() }, body: JSON.stringify({ name: "Test", email: `test-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), adult: "yes" }) });
  const cookie = res.headers.get("set-cookie")!.split(";")[0];
  const call = async (path: string, method = "GET", body?: unknown) => {
    const raw = body instanceof Uint8Array || body instanceof FormData;
    const r = await fetch(URL_ + path, { method, headers: { cookie, ...(raw ? {} : json) }, body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, text, body: r.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
  };
  return call;
}

test("mature books: asked once, then every chapter plays, and only for its owner", { skip: !URL_ && "set VOXBOOK_URL" }, async () => {
  const [me, other] = [await person(), await person()];
  const title = `Private ${crypto.randomUUID()}`;
  const text = "They were both thirty. She was naked, moaning softly.";
  const form = new FormData();
  form.set("title", title);
  form.set("file", new File([`chapter,text\n"One","${text}"\n"Two","The wind blows down the street."`], "a.csv"));
  const book = (await me("/api/upload", "POST", form)).body.id;
  try {
    const [one, two] = [...(await me(`/library/${book}`)).text.matchAll(/([a-f0-9]{24})\\?",\\?"chapterNumber/g)].map((m) => m[1]);
    const read = (call: typeof me, chapterId: string) => call("/api/analyze-chapter", "POST", { chapterId, quick: true });
    await me(`/api/chapters/${one}`, "PATCH", { lastPositionSeconds: 2 });
    const asked = await read(me, one);
    assert.deepEqual([asked.body.ask, asked.body.segments, asked.body.rawText, asked.body.lastPositionSeconds], [true, [], "", 2], "off by default, place kept");
    assert.ok(!(await read(me, two)).body.ask, "other chapters just play");
    assert.equal((await me("/api/account", "PATCH", { mature: "yes" })).status, 400);
    assert.equal((await me("/api/account", "PATCH", { mature: true })).status, 200);
    const open = (await read(me, one)).body;
    assert.ok(!open.ask && !open.blocked);
    assert.equal(open.segments.map((s: { text: string }) => s.text).join(" "), text, "no word skipped or changed");
    assert.equal(open.lastPositionSeconds, 2);
    // Private
    assert.equal((await read(other, one)).status, 404);
    assert.equal((await fetch(`${URL_}/api/account`, { method: "PATCH", headers: json, body: '{"mature":true}' })).status, 401);
    for (const [who, path] of [[other, `/library/${book}`], [other, `/library/${book}/notes`], [other, "/library"], [other, "/api/audio"]] as const) assert.ok(!(await who(path)).text.includes(title), path);
    for (const path of ["/", "/auth", "/saved", "/manifest.webmanifest", `/library/${book}`]) assert.ok(!(await (await fetch(URL_ + path)).text()).includes(title), path);
    await me("/api/account", "PATCH", { mature: false });
    assert.equal((await read(me, one)).body.ask, true, "can be switched off again");
  } finally {
    await me(`/api/books/${book}`, "DELETE");
  }
});

test("voices and synced audio belong to one account", { skip: !URL_ && "set VOXBOOK_URL" }, async () => {
  const [me, other] = [await person(), await person()];
  const upload = async (title: string) => {
    const form = new FormData();
    form.set("title", title);
    form.set("file", new File(['chapter,text\n"One","The wind blows down the street and I look at the window."'], "a.csv"));
    return (await me("/api/upload", "POST", form)).body.id as string;
  };
  const [book, second] = [await upload("First"), await upload("Second")];
  try {
    // Voices
    assert.deepEqual((await me(`/api/voices?book=${book}`)).body, { type: null, fixed: false, characters: [], cast: { people: {}, narrator: "auto", man: "manly", woman: "af_heart", otherMan: "am_michael", otherWoman: "af_bella" } });
    await me("/api/voices", "PATCH", { bookId: book, full: false }); // like a book from before the full cast
    const first = await me("/api/voices", "PATCH", { bookId: book, first: true, cast: { man: "husky" } });
    assert.equal(first.body.cast.man, "husky");
    const later = await me("/api/voices", "PATCH", { bookId: book, first: true, cast: { man: "deep" } });
    assert.equal(later.body.cast.man, "husky", "a second computer does not overwrite the choice");
    assert.equal((await me("/api/voices", "PATCH", { bookId: second, first: true, cast: {} })).body.cast.man, "husky", "a new book gets the account's male voice");
    await me("/api/voices", "PATCH", { bookId: book, cast: { man: "deep", woman: "af_bella" }, type: "studio" });
    const now = (await me(`/api/voices?book=${book}`)).body;
    assert.deepEqual([now.type, now.fixed, now.cast.man, now.cast.woman, now.cast.otherMan], ["studio", true, "deep", "af_bella", "am_fenrir"]);
    assert.equal((await me(`/api/voices?book=${second}`)).body.cast.man, "husky", "another book keeps its voices");
    assert.equal((await me("/api/voices", "PATCH", { bookId: book, cast: { man: "robot" } })).status, 400);
    assert.equal((await other(`/api/voices?book=${book}`)).status, 404);
    assert.equal((await other("/api/voices", "PATCH", { bookId: book, cast: { man: "manly" } })).status, 404);

    // Audio
    const [, chapter] = (await me(`/library/${book}`)).text.match(/([a-f0-9]{24})\\?",\\?"chapterNumber/)!;
    const data = (await me("/api/analyze-chapter", "POST", { chapterId: chapter, quick: true })).body;
    const at = `/api/chapters/${chapter}/audio`;
    const part = `${at}?make=testtest1&index=0`;
    assert.equal((await me(part, "POST", new Uint8Array(4000))).status, 200);
    const finish = { make: "testtest1", size: 4000, seconds: 50, cues: data.segments.map((_: unknown, i: number) => i), made: "2-husky" };
    assert.equal((await other(part, "POST", new Uint8Array(4000))).status, 404);
    assert.equal((await me(at, "PUT", finish)).status, 200);
    const synced = (await me("/api/audio")).body;
    assert.equal(synced.used, 4000);
    assert.deepEqual(synced.books[0].chapters.map((c: { bytes: number; outdated: boolean }) => [c.bytes, c.outdated]), [[4000, true]], "made with his old voice");
    await me("/api/voices", "PATCH", { bookId: book, cast: { man: "husky", woman: "af_heart" } });
    assert.equal((await me("/api/audio")).body.books[0].chapters[0].outdated, false);
    assert.deepEqual((await other("/api/audio")).body.books, []);
    assert.equal((await other(`/api/audio?for=${chapter}`)).status, 404);
    assert.equal((await other(part)).status, 404);
    assert.equal((await other("/api/audio", "DELETE", { chapters: [chapter] })).status, 404);
    assert.equal((await fetch(URL_ + part)).status, 401);
    assert.equal((await fetch(`${URL_}/api/audio`)).status, 401);
    assert.equal((await me("/api/audio", "DELETE", { chapters: [chapter] })).status, 200);
    assert.equal((await me("/api/audio")).body.used, 0);
    assert.equal((await me(part)).status, 404);
  } finally {
    for (const id of [book, second]) await me(`/api/books/${id}`, "DELETE");
  }
});

test("full cast: characters have voices, only the owner can change them", { skip: !URL_ && "set VOXBOOK_URL" }, async () => {
  const [me, other] = [await person(), await person()];
  const form = new FormData();
  form.set("title", "Two friends");
  form.set("file", new File(['chapter,text\n"One","“Where were you?” asked Nora. “I was at home,” said Daniel. “I waited,” said Nora. “I know,” said Daniel."'], "a.csv"));
  const book = (await me("/api/upload", "POST", form)).body.id;
  try {
    const { cast, characters } = (await me(`/api/voices?book=${book}`)).body;
    assert.deepEqual(characters.map((c: { name: string }) => c.name).sort(), ["Daniel", "Nora"]);
    assert.notEqual(cast.people.Nora, cast.people.Daniel);
    const changed = await me("/api/voices", "PATCH", { bookId: book, person: { name: "Nora", voice: "af_nova" } });
    assert.equal(changed.body.cast.people.Nora, "af_nova");
    assert.equal((await me(`/api/voices?book=${book}`)).body.cast.people.Nora, "af_nova");
    for (const person of [{ name: "Nora", voice: "robot" }, { name: "Nobody", voice: "af_nova" }, null]) assert.equal((await me("/api/voices", "PATCH", { bookId: book, person })).status, 400);
    assert.equal((await other("/api/voices", "PATCH", { bookId: book, person: { name: "Nora", voice: "af_kore" } })).status, 404);
    assert.equal((await other(`/library/${book}/cast`)).status, 404);
    const [, chapter] = (await me(`/library/${book}`)).text.match(/([a-f0-9]{24})\\?",\\?"chapterNumber/)!;
    const lines = async () => (await me("/api/analyze-chapter", "POST", { chapterId: chapter, quick: true })).body.segments as { text: string; speaker?: string }[];
    assert.equal((await lines()).find((l) => l.text.includes("Where"))?.speaker, "Nora");
    assert.equal((await me("/api/voices", "PATCH", { bookId: book, full: false })).body.cast.people, undefined);
    assert.ok((await lines()).every((l) => !l.speaker));
    assert.equal((await me("/api/voices", "PATCH", { bookId: book, full: true })).body.cast.people.Nora, "af_nova", "switching off and on keeps the choices");
  } finally {
    await me(`/api/books/${book}`, "DELETE");
  }
});
