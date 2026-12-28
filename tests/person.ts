import assert from "node:assert/strict";

/** A running VoxBook to test against: VOXBOOK_URL=http://localhost:3000 npm test. Use a local one, because it makes accounts. */
export const URL_ = process.env.VOXBOOK_URL;
export const json = { "content-type": "application/json" };

/** Makes an account and returns a way to send requests as that person. */
export async function person() {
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
export type Call = Awaited<ReturnType<typeof person>>;

/** Uploads a small book and returns its ID and the IDs of its chapters. */
export async function uploadBook(call: Call, title: string, chapters: [string, string][]) {
  const form = new FormData();
  form.set("title", title);
  form.set("file", new File([`chapter,text\n${chapters.map((c) => c.map((x) => `"${x}"`).join(",")).join("\n")}`], "a.csv"));
  const made = await call("/api/upload", "POST", form);
  assert.equal(made.status, 201, made.text);
  return { id: made.body.id as string, chapters: await chapterIds(call, made.body.id) };
}
export const chapterIds = async (call: Call, book: string) => [...new Set([...(await call(`/library/${book}`)).text.matchAll(/([a-f0-9]{24})\\?",\\?"chapterNumber/g)].map((m) => m[1]))];
export const openChapter = (call: Call, chapterId: string) => call("/api/analyze-chapter", "POST", { chapterId, quick: true });
