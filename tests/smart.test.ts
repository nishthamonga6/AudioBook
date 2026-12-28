import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { analyzeChapter } from "../lib/analysis";
import { AiLimit, askSmart, ProhibitedContent, Refused } from "../lib/analysis/llm";
import { characterMap, mergeMap, passagesFor, recentText } from "../lib/smart";

const realFetch = globalThis.fetch;
const key = process.env.GEMINI_API_KEY;
before(() => void (process.env.GEMINI_API_KEY = "test"));
after(() => {
  globalThis.fetch = realFetch;
  if (key === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = key;
});
let sent: string[] = [];
const ai = (answer: () => Response) => {
  sent = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => (sent.push(String(init.body)), answer())) as typeof fetch;
};
const says = (value: unknown) => () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
const input = { title: "T", question: "", text: "Nora left." };

test("refusals, limits and answers are told apart", async () => {
  ai(says({ found: true, answer: "Nora left." }));
  assert.equal((await askSmart("recap", input)).answer, "Nora left.");
  ai(() => Response.json({ promptFeedback: { blockReason: "SAFETY" } }));
  await assert.rejects(askSmart("recap", input), Refused);
  ai(() => Response.json({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }));
  await assert.rejects(askSmart("ask", input), ProhibitedContent);
  ai(() => new Response("quota", { status: 429 }));
  await assert.rejects(askSmart("relations", input), AiLimit);
});

test("without permission no text is sent, and the chapter is still read", async () => {
  ai(says({}));
  const r = await analyzeChapter("The wind blows.", null, false);
  assert.deepEqual([r.source, r.blocked, sent.length], ["rules", false, 0]);
});

const talk = "“Where were you?” asked Nora. “At home,” said Daniel. “I waited,” said Nora. “I know,” said Daniel.";
test("the map counts who talks to whom, and the AI cannot add people", () => {
  const map = characterMap([talk]);
  assert.deepEqual(map.people.map((p) => p.name).sort(), ["Daniel", "Nora"]);
  assert.deepEqual(map.links, [{ a: "Daniel", b: "Nora", talks: 3 }]);
  const better = mergeMap(map, { people: [{ name: "Nora", about: "waits a lot" }, { name: "Spoiler", about: "x" }], links: [{ a: "Nora", b: "Daniel", how: "old friends" }, { a: "Nora", b: "Spoiler", how: "enemies" }] });
  assert.equal(better.people.length, 2);
  assert.equal(better.people.find((p) => p.name === "Nora")!.about, "waits a lot");
  assert.deepEqual(better.links, [{ a: "Daniel", b: "Nora", talks: 3, how: "old friends" }]);
  assert.deepEqual(mergeMap(map, { people: "no" as never, links: undefined }), map);
});

test("long books are cut down: the latest chapter whole, the older ones in part", () => {
  const chapters = Array.from({ length: 40 }, (_, i) => ({ title: `Chapter ${i + 1}`, text: `start${i} ${"word ".repeat(3000)} end${i}` }));
  const text = recentText(chapters);
  assert.ok(text.length < 100_000);
  assert.ok(text.includes("start39") && text.includes("end39") && text.includes("start0") && text.includes("end0"));
  assert.ok(text.indexOf("start0") < text.indexOf("start39"));
  assert.ok(recentText([{ title: "Huge", text: "x".repeat(500_000) }]).length < 100_000);
});

test("a question finds its passage in a long book", () => {
  const chapters = Array.from({ length: 60 }, (_, i) => ({ title: `Chapter ${i + 1}`, text: Array.from({ length: 12 }, () => "The road went on and on under the grey sky. ".repeat(12)).join("\n\n") }));
  chapters[7].text += "\n\nThe lighthouse keeper hid the brass key under the stove.";
  const text = passagesFor("Where did the keeper hide the key?", chapters, 20_000);
  assert.ok(text.includes("brass key") && text.length < 25_000);
  assert.ok(text.includes("## Chapter 8"));
});
