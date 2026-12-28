import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeByRules, analyzeChapter } from "../lib/analysis";
import { askTeller } from "../lib/analysis/llm";
import { perform } from "../lib/analysis/scenes";
import { findTellers, guessTeller } from "../lib/analysis/teller";
import { START, trim } from "../lib/player/ambience";
import { direct, MEN } from "../lib/player/direction";
import { spokenText } from "../lib/player/heat";
import type { Feel, Segment } from "../lib/types";

const cast = { narrator: "auto", man: "manly" } as const;
const rules = (text: string) => analyzeByRules(text, guessTeller(text)).segments;
const feelOf = (text: string, part: string) => rules(text).find((s) => s.text.includes(part))!.feel;

test("without AI, words and tags still say what somebody feels", () => {
  assert.equal(feelOf("“Who’s there?” I called. My voice shook, and I froze.", "there"), "fear");
  assert.equal(feelOf("“You lying piece of filth!” she shouted.", "filth"), "anger");
  assert.equal(feelOf("I sat beside the grave and cried. I would never hear him laugh again.", "grave"), "sad");
  assert.equal(feelOf("“She’s alive!” he laughed.", "alive"), "joy");
  assert.equal(feelOf("“You will regret this,” he sneered.", "regret"), "harsh");
  assert.equal(feelOf("“I love you,” he murmured.", "love"), "tender");
  assert.equal(feelOf("The town was built in stone.", "town"), "calm");
});

test("trembling and gasping inside a love scene is not fear", () => {
  assert.equal(feelOf("They were both thirty. She was naked, trembling, and moaned against his lips. “Don’t stop,” she gasped.", "stop"), "desire");
});

const line = (feel: Feel, pov: "male" | "female", other = false): Segment[] => [{ text: "“I was there, all night long.”", pov, feel, power: 3, mood: "neutral", rate: 1, pauseAfterMs: 300, paragraph: 0, ...(other ? { other } : {}) }];
test("every feeling is played differently, by every voice, and stays the same person", () => {
  for (const pov of ["male", "female"] as const)
    for (const other of [false, true]) {
      const played = (["calm", "tense", "fear", "anger", "harsh", "sad", "joy", "tender", "urgent"] as const).map((f) => direct(line(f, pov, other), 0, cast));
      assert.equal(new Set(played.map((d) => JSON.stringify(d))).size, played.length, `${pov} ${other}`);
      assert.equal(new Set(played.map((d) => d.voice)).size, 1);
      const pitch = played.map((d) => (d.sound?.pitch ?? 1) / (pov === "male" && !other ? MEN.manly.sound!.pitch : 1));
      assert.ok(pitch.every((p) => p > 0.95 && p < 1.05), "a changed pitch would be somebody else");
      const [calm, , fear, anger, , sad] = played;
      assert.ok(anger.gain > calm.gain && sad.gain < calm.gain && fear.speed > calm.speed && sad.speed < calm.speed);
      assert.ok(fear.delivery !== 0 && anger.delivery !== 0, "no voice is left without melody");
    }
});

test("the voice hears fear and anger in the signs, and no word changes", () => {
  assert.equal(spokenText(line("fear", "male"), 0), "“I was there… all night long.”");
  assert.equal(spokenText(line("anger", "male"), 0), "“I was there, all night long!”");
  assert.equal(spokenText(line("calm", "male"), 0), "“I was there, all night long.”");
});

const HIS = "I wait by the car and watch the door. She comes out, and she pulls her coat around her. I know her walk. I would know her anywhere. ".repeat(2);
test("a man's chapter is read by a man, also when nobody but the rules has looked", () => {
  const text = `${HIS}\n\n“You came,” I say.\n\n“You asked me to,” she says.\n\n“I did.”\n\n“Then talk.”`;
  assert.equal(guessTeller(text), "male");
  const s = perform(rules(text), guessTeller(text));
  assert.ok(s.filter((x) => !x.text.startsWith("“")).every((x) => x.pov === "male"));
  assert.deepEqual(s.filter((x) => x.text.startsWith("“")).map((x) => x.pov), ["male", "female", "male", "female"]);
  assert.equal(direct(s, 0, cast).voice, MEN.manly.voice);
});

test("the name above a chapter tells who says I", () => {
  const plain = "I wait by the road and think about the day. I count the cars. I am tired and I am cold. ".repeat(12);
  const found = findTellers(["Adrian", "Elena", "Adrian", "Elena"].map((n, i) => ({ title: `Chapter ${i + 1}`, rawText: `${n}\n\n${plain}` })));
  assert.deepEqual(found.map((f) => f.teller), ["male", "female", "male", "female"]);
});

/** Stands in for Gemini: labels everything as sad, and refuses a request with the word in it. */
async function withAi<T>(refuse: (text: string) => string | null, run: () => Promise<T>) {
  const [real, key] = [globalThis.fetch, process.env.GEMINI_API_KEY];
  process.env.GEMINI_API_KEY = "test";
  let asked = 0;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    asked++;
    const input: string = JSON.parse(init.body as string).contents[0].parts[0].text;
    const pieces = input.startsWith("{") ? (JSON.parse(input).pieces as { i: number; text: string }[]) : null;
    const no = refuse(pieces ? pieces.map((p) => p.text).join(" ") : input);
    if (no) return Response.json({ promptFeedback: { blockReason: no } });
    const answer = pieces ? { minorInSexualContent: false, segments: pieces.map(({ i }) => ({ i, pov: "male", mood: "dramatic", feel: "sad", power: 2, rate: 1, pauseAfterMs: 300 })) } : { reason: "", teller: "male" };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
  }) as typeof fetch;
  try {
    return { result: await run(), asked };
  } finally {
    globalThis.fetch = real;
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  }
}
const LONG = Array.from({ length: 200 }, (_, i) => (i === 120 ? "The forbidden sentence stands exactly here, in the middle of the chapter, and nowhere else." : `This is sentence number ${i}, which is long enough to be a line of its own when it is read to somebody.`)).join("\n\n");

test("one refused passage costs only its own lines", async () => {
  const { result, asked } = await withAi((t) => (t.includes("forbidden") ? "SAFETY" : null), () => analyzeChapter(LONG));
  assert.equal(result.source, "llm");
  assert.equal(result.complete, true, "it is not asked again");
  const sad = result.segments.filter((s) => s.feel === "sad").length;
  assert.ok(sad >= 185 && sad < 200, `${sad} of 200 lines kept the AI's label`);
  assert.ok(asked <= 17);
});

test("all refused: the rules do it. The child safety stop still stops the chapter", async () => {
  const all = await withAi(() => "SAFETY", () => analyzeChapter(LONG));
  assert.deepEqual([all.result.source, all.result.refused, all.result.blocked], ["rules", true, false]);
  assert.ok(all.asked <= 17);
  const stop = await withAi((t) => (t.includes("forbidden") ? "PROHIBITED_CONTENT" : null), () => analyzeChapter(LONG));
  assert.equal(stop.result.blocked, true);
});

test("who tells the chapter is asked again without its explicit paragraphs", async () => {
  const text = `${HIS.repeat(3)}\n\nShe was naked and moaning.`;
  assert.equal((await withAi((t) => (t.includes("naked") ? "SAFETY" : null), () => askTeller(text))).result, "male");
});

test("background sound stays well below the voice", () => {
  const loud = { fireplace: 0.128, lofi: 0.104, rain: 0.158, "mood-action": 0.075, "mood-dramatic": 0.129, "mood-neutral": 0.088, "mood-romantic": 0.128, "mood-sad": 0.12, "mood-sensual": 0.116, "mood-suspense": 0.182 };
  for (const [track, rms] of Object.entries(loud)) {
    const below = 20 * Math.log10((rms * trim(track) * START) / 0.09);
    assert.ok(below <= -17.9 && below > -22, `${track} ${below.toFixed(1)} dB`);
    assert.ok(trim(track) <= 1);
  }
});
