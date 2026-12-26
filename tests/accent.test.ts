import assert from "node:assert/strict";
import { test } from "node:test";
import { direct, MEN, type ManVoice } from "../lib/player/direction";
import { pickVoices } from "../lib/player/voices";
import { MOODS, POVS, type Segment } from "../lib/types";

test("every expressive voice, and every voice mixed into it, is American", () => {
  for (const man of Object.keys(MEN) as ManVoice[])
    for (const pov of POVS)
      for (const mood of MOODS)
        for (const text of ["I walk home.", "“Come home!”"]) {
          const s: Segment[] = [{ text, pov, mood, rate: 1, pauseAfterMs: 0, paragraph: 0 }];
          for (const narrator of ["auto", "female", "male"] as const) {
            const d = direct(s, 0, { narrator, man });
            for (const v of [d.voice, d.toward, d.breath]) assert.ok(!v || /^a[fm]_/.test(v), `${man} ${mood} ${v}`);
          }
        }
});

const device = (...list: [string, string, boolean?][]) =>
  list.map(([name, lang, localService = true]) => ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice);

test("the basic voices are American when the device has any", () => {
  const mac = device(["Daniel (English (UK))", "en-GB"], ["Reed (English (UK))", "en-GB"], ["Reed (English (US))", "en-US"], ["Samantha", "en-US"], ["Fred", "en-US"], ["Google US English", "en-US", false], ["Google UK English Female", "en-GB", false], ["Google UK English Male", "en-GB", false]);
  const v = pickVoices(mac, "en");
  assert.equal(v.male.voice?.name, "Reed (English (US))");
  assert.equal(v.female.voice?.name, "Samantha");
  assert.equal(v.narrator.voice?.name, "Google US English");
  const windows = pickVoices(device(["Microsoft George", "en-GB"], ["Microsoft David", "en-US"], ["Microsoft Zira", "en-US"]), "en");
  assert.equal(windows.male.voice?.name, "Microsoft David");
});

test("a device with only British voices still reads", () => {
  assert.equal(pickVoices(device(["Daniel", "en-GB"], ["Kate", "en-GB"]), "en").male.voice?.name, "Daniel");
});
