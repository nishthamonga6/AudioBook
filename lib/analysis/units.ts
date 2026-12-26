export interface Unit {
  text: string;
  paragraph: number;
  dialogue: boolean;
}

const MAX = 260;
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const QUOTED = /“[^”]*(?:”|$)|«[^»]*(?:»|$)|(?<![\p{L}\p{N}])"[^"]+(?:"|$)/gu;

/** A quoted phrase inside a sentence (the so-called "Queen") is not someone speaking. */
const isSpeech = (q: string) => /[.,!?…—–।-]["”»]?$/.test(q) || q.split(/\s+/).length >= 4;

function wrap(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > MAX) {
    const head = rest.slice(0, MAX);
    let cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": "), head.lastIndexOf("— ")) + 1;
    if (cut < 80) cut = head.lastIndexOf(" ");
    if (cut < 1) cut = MAX;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Sentences, with very short neighbours joined so narration does not sound chopped up. */
function split(text: string): string[] {
  const out: string[] = [];
  for (const { segment } of sentences.segment(text)) {
    for (const piece of wrap(segment.trim())) {
      const last = out.at(-1);
      if (last && last.length + piece.length < 110) out[out.length - 1] = `${last} ${piece}`;
      else out.push(piece);
    }
  }
  return out;
}

/** Cuts a chapter into speakable units: dialogue apart from narration, text kept word for word. */
export function toUnits(rawText: string): Unit[] {
  const units: Unit[] = [];
  const paragraphs = rawText.split(/\n{2,}/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  paragraphs.forEach((p, paragraph) => {
    const add = (text: string, dialogue: boolean) => {
      for (const t of split(text)) {
        const last = units.at(-1);
        // Nothing to pronounce (a stray dash or dot): attach it to what came before.
        if (!/[\p{L}\p{N}]/u.test(t)) {
          if (last?.paragraph === paragraph) last.text += t;
          continue;
        }
        units.push({ text: t, paragraph, dialogue });
      }
    };
    let from = 0;
    for (const m of p.matchAll(QUOTED)) {
      if (!isSpeech(m[0])) continue;
      add(p.slice(from, m.index), false);
      add(m[0], true);
      from = m.index + m[0].length;
    }
    add(p.slice(from), false);
  });
  return units;
}
