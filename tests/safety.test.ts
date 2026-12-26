import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { analyzeChapter } from "../lib/analysis";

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
