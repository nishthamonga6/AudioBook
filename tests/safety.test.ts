import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import { analyzeChapter } from "../lib/analysis";
import { isMature } from "../lib/analysis/rules";

// Stopped by the word rules; whether it is really a problem is for the (pretend) AI to say.
const flagged = "The case was about a sixteen year old. Much later, two adults were naked, moaning.";
const realFetch = globalThis.fetch;
const keys = { gemini: process.env.GEMINI_API_KEY };
before(() => void (process.env.GEMINI_API_KEY = "test"));
after(() => {
  globalThis.fetch = realFetch;
  if (keys.gemini === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = keys.gemini;
});

/** Answers the careful read with `review`, and the line-by-line pass with `labels`. */
function ai(review: unknown, labels: unknown = { minorInSexualContent: false, segments: [] }) {
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const careful = String(init.body).includes("Review it carefully");
    const answer = careful ? review : labels;
    if (answer === "down") return new Response("no", { status: 400 });
    if (answer === "refused") return Response.json({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } });
    if (answer === "too explicit") return Response.json({ promptFeedback: { blockReason: "SAFETY" } });
    if (answer === "stopped halfway") return Response.json({ candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: "{" }] } }] });
    return Response.json({ candidates: [{ content: { parts: [{ text: typeof answer === "string" ? answer : JSON.stringify(answer) }] } }] });
  }) as typeof fetch;
}

test("a false alarm is read out once a careful read clears it", async () => {
  ai({ reason: "", shown: false });
  const r = await analyzeChapter(flagged);
  assert.ok(!r.blocked && r.segments.length > 0);
});

test("everything short of a clear all-clear stays blocked", async () => {
  for (const review of [{ reason: "", shown: true }, { reason: "" }, { shown: "false" }, "not json", "down", "refused"]) {
    ai(review);
    const r = await analyzeChapter(flagged);
    assert.ok(r.blocked && !r.segments.length, JSON.stringify(review));
  }
});

test("a cleared chapter must pass the line-by-line check as well", async () => {
  ai({ reason: "", shown: false }, "down");
  assert.ok((await analyzeChapter(flagged)).blocked);
  ai({ reason: "", shown: false }, "refused");
  assert.ok((await analyzeChapter(flagged)).blocked);
});

test("without an AI the word rules have the last word", async () => {
  delete process.env.GEMINI_API_KEY;
  const openai = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  assert.ok((await analyzeChapter(flagged)).blocked);
  if (openai !== undefined) process.env.OPENAI_API_KEY = openai;
  process.env.GEMINI_API_KEY = "test";
});

const grownUps = "They were both thirty. She was naked, moaning softly. “Stay,” he said.";

test("an AI that refuses an adult chapter never stops it: the word rules cast it, word for word", async () => {
  for (const refusal of ["too explicit", "stopped halfway"]) {
    ai("down", refusal);
    const r = await analyzeChapter(grownUps);
    assert.ok(!r.blocked && r.refused && r.source === "rules" && !r.notice, refusal);
    assert.equal(r.segments.map((s) => s.text).join(" "), grownUps);
  }
});

test("a refused chapter is not sent to the AI a second time", async () => {
  ai("down", "too explicit");
  let calls = 0;
  const answer = globalThis.fetch;
  globalThis.fetch = ((...a: Parameters<typeof fetch>) => (calls++, answer(...a))) as typeof fetch;
  await analyzeChapter(grownUps);
  assert.equal(calls, 1);
});

test("OpenAI's refusals count as well", async () => {
  const old = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  try {
    for (const body of [{ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] }, { incomplete_details: { reason: "content_filter" } }]) {
      globalThis.fetch = (async () => Response.json(body)) as typeof fetch;
      const r = await analyzeChapter(grownUps);
      assert.ok(!r.blocked && r.refused && r.segments.length);
    }
  } finally {
    process.env.GEMINI_API_KEY = "test";
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  }
});

test("a refusal does not clear a chapter that may involve someone under 18", async () => {
  ai("too explicit", "too explicit");
  assert.ok((await analyzeChapter(flagged)).blocked);
  ai({ reason: "", shown: false }, "too explicit");
  assert.ok((await analyzeChapter(flagged)).blocked);
  ai("down", "refused"); // the AI's child safety refusal
  assert.ok((await analyzeChapter(grownUps)).blocked);
});

test("mature chapters are recognised without AI, and mentions are not", () => {
  assert.ok(isMature(grownUps));
  assert.ok(!isMature("He kissed her in the rain and she held his hand."));
  assert.ok(!isMature(`The statue was naked. ${"The road went on. ".repeat(40)} He gave a moan.`));
});

test("the example anyone can see has nothing mature in it", () => {
  for (const file of ["components/ScenePreview.tsx", "app/auth/page.tsx", "app/manifest.ts"]) assert.ok(!isMature(readFileSync(file, "utf8")), file);
});
