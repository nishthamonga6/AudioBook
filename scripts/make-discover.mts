// Turns Project Gutenberg's plain text files into the chapters of the Discover page.
// Run with: npm run discover -- <folder with 345.txt, 11.txt, ...>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { limitLength, countWords } from "../lib/parsers/structure";
import type { ParsedChapter } from "../lib/types";

const from = process.argv[2];
const BOOKS: [string, number, RegExp][] = [
  ["alice", 11, /^CHAPTER [IVXLC]+\./],
  ["looking-glass", 12, /^CHAPTER [IVXLC]+\./],
  ["anne", 45, /^CHAPTER [IVXLC]+\./],
  ["pride", 1342, /^(?:CHAPTER|Chapter) [IVXLC]+\.?\]?$/],
  ["persuasion", 105, /^CHAPTER [IVXLC]+\.$/],
  ["jane-eyre", 1260, /^CHAPTER [IVXLC]+(?:—.*)?$/],
  ["frankenstein", 84, /^(?:Letter|Chapter) \d+$/],
  ["wild", 215, /^Chapter [IVXLC]+\./],
  ["worlds", 36, /^[IVXLC]+\.$/],
  ["hound", 2852, /^Chapter \d+\./],
  ["dracula", 345, /^CHAPTER [IVXLC]+$/],
  ["screw", 209, /^(?:[IVXLC]+|0)$/],
];
/** Frankenstein opens with four letters, The Turn of the Screw with a prologue. */
function name(id: string, i: number, title: string) {
  if (id === "frankenstein") return i < 4 ? `Letter ${i + 1}` : `Chapter ${i - 3}`;
  if (id === "screw") return i ? `Chapter ${i}` : "Prologue";
  return title ? `${i + 1}. ${title}` : `Chapter ${i + 1}`;
}
const caps = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s“(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (A|An|And|At|By|For|In|Of|On|The|To|Which|With) /g, (w) => w.toLowerCase()) : s);

mkdirSync("data/discover", { recursive: true });
const sizes: Record<string, { chapters: number; words: number }> = {};
for (const [id, number, heading] of BOOKS) {
  const raw = readFileSync(`${from}/${number}.txt`, "utf8").replace(/\r/g, "").replace(/^\uFEFF/, "");
  // Without its header and footer the text is simply a public-domain book.
  const body = raw.slice(raw.indexOf("\n", raw.indexOf("*** START OF")), raw.indexOf("*** END OF"));
  const story = body
    .replace("Chapter I.]", "]\n\nCHAPTER I.\n\n") // Pride and Prejudice hides its first heading in a picture
    .replace(/\n\s*THE TURN OF THE SCREW\s*\n(?=\s*The story had held us)/, "\n\n0\n\n")
    .replace(/(?:CHISWICK PRESS:|_There’s More to Follow!_)(?![\s\S]*\nCHAPTER )[\s\S]*$/, "")
    .replace(/\s*(?:THE END|Finis)\s*$/, "");
  const blocks = story
    .replace(/\[Illustration(?:[^[\]]|\[[^\]]*\])*\]/g, "\n\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const chapters: ParsedChapter[] = [];
  for (const block of blocks) {
    const [first, ...rest] = block.split("\n").map((l) => l.trim());
    if (heading.test(first)) {
      const own = first.replace(/^(?:chapter|letter)?\s*(?:[IVXLC]+|\d+)\b[.\]—]*\s*/i, "").replace(/[.\]]+$/, "");
      const name = own || (rest.length ? rest.join(" ") : "");
      chapters.push({ title: caps(name.replace(/[._\]]+$/, "").replace(/_/g, "")), text: "" });
    } else if (chapters.length) {
      const text = block.replace(/\s*\n\s*/g, " ").replace(/_/g, "").replace(/--/g, "—").replace(/(?:\* *){3,}/g, "").trim();
      const c = chapters.at(-1)!;
      // A short line without a full stop straight after the heading is the chapter's name.
      if (!c.text && !c.title && text.length < 90 && !/[.!?…”]$/.test(text.replace(/\.$/, text === text.toUpperCase() ? "" : "."))) c.title = caps(text.replace(/\.$/, "").replace(/—continued$/, ""));
      else if (/[\p{L}\p{N}]/u.test(text)) c.text += `${c.text ? "\n\n" : ""}${text}`;
    }
  }
  const real = chapters.filter((c) => countWords(c.text) > 150).map((c, i) => ({ title: name(id, i, c.title), text: c.text }));
  const out = limitLength(real);
  sizes[id] = { chapters: out.length, words: out.reduce((n, c) => n + countWords(c.text), 0) };
  writeFileSync(`data/discover/${id}.json.gz`, gzipSync(JSON.stringify(out), { level: 9 }));
  console.log(id, sizes[id], real.length, "|", out[0].title, "|", out[0].text.slice(0, 60), "|", out.at(-1)!.title, "|", out.at(-1)!.text.slice(-50));
}
writeFileSync("data/discover/index.json", `${JSON.stringify(sizes, null, 2)}\n`);
