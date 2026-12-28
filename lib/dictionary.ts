import "server-only";
import { Definition as Cached } from "@/models/Definition";
import { HttpError } from "./http";
import { roots, type Definition, type Meaning } from "./words";

// Both are free, need no key and use Wiktionary's text (CC BY-SA). They only ever get the single word.
const WAIT_MS = 6000;
const DAY = 86_400_000;
const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
const clean = (html: string) =>
  html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

interface Raw {
  partOfSpeech?: string;
  definitions?: { definition?: string; example?: string; examples?: string[] }[];
}
/** At most two meanings of each kind, four in all. */
function pick(entries: Raw[]): Meaning[] {
  return entries
    .flatMap(({ partOfSpeech, definitions }) =>
      (definitions ?? [])
        .map((d) => ({ part: clean(partOfSpeech ?? "").toLowerCase(), text: clean(d.definition ?? "").slice(0, 400), example: clean(d.example ?? d.examples?.[0] ?? "").slice(0, 300) || undefined }))
        .filter((d) => d.text)
        .slice(0, 2),
    )
    .slice(0, 4);
}

/** null = that word is not in it. Throws when the dictionary cannot be reached. */
async function first(word: string): Promise<Meaning[] | null> {
  const res = await get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`dictionary ${res.status}`);
  return pick(((await res.json()) as { meanings?: Raw[] }[]).flatMap((e) => e.meanings ?? []));
}
async function second(word: string): Promise<Meaning[] | null> {
  const res = await get(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`wiktionary ${res.status}`);
  return pick(((await res.json()) as { en?: Raw[] }).en ?? []);
}

async function find(word: string): Promise<Meaning[]> {
  const known = await Cached.findById(word).lean();
  if (known) return known.meanings as Meaning[];
  let failed = 0;
  const ask = (source: typeof first) => source(word).then((m) => m ?? [], () => (failed++, [] as Meaning[]));
  // The second one joins in when the first has nothing, or is slow.
  const one = ask(first);
  const two = Promise.race([one, new Promise<Meaning[]>((r) => setTimeout(r, 1200, []))]).then((m) => (m.length ? m : ask(second)));
  const some = (p: Promise<Meaning[]>) => p.then((m) => (m.length ? m : Promise.reject(new Error("nothing"))));
  const found = await Promise.any([some(one), some(two)]).catch(() => [] as Meaning[]);
  if (!found.length && failed) throw new HttpError(503, "The dictionary does not answer right now. Try again in a moment.");
  // Words nobody knows are asked again after a week.
  await Cached.updateOne({ _id: word }, { $set: { meanings: found, expiresAt: new Date(Date.now() + (found.length ? 180 : 7) * DAY) } }, { upsert: true });
  return found;
}

/** The meaning of a word, or of the word it comes from. */
export async function define(word: string): Promise<Definition | null> {
  for (const form of [word, ...roots(word)]) {
    const meanings = await find(form);
    if (meanings.length) return { word: form, meanings };
  }
  return null;
}
