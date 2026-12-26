import mammoth from "mammoth";
import type { ParsedChapter } from "../types";
import { limitLength, toChapters } from "./structure";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#39|\w+);/g, (m, name) => ENTITIES[name] ?? m)
    .trim();

export async function parseDocx(buffer: Buffer): Promise<ParsedChapter[]> {
  const { value: html } = await mammoth.convertToHtml(
    { buffer },
    { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
  );
  const blocks = [...html.matchAll(/<(h[1-6]|p|li|tr)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)]
    .map(([, tag, inner]) => ({
      tag,
      text: tag === "tr" ? plain(inner.replace(/<\/t[dh]>/g, " ")) : plain(inner),
    }))
    .filter((b) => b.text);

  // Word heading styles are the best signal. Use the biggest level that appears more than once.
  const level = ["h1", "h2", "h3"].find((h) => blocks.filter((b) => b.tag === h).length > 1);
  if (level) {
    const chapters: ParsedChapter[] = [];
    let front = "";
    for (const b of blocks) {
      if (b.tag === level) chapters.push({ title: b.text.replace(/\s+/g, " ").slice(0, 120), text: "" });
      else if (chapters.length) chapters.at(-1)!.text += `${b.text}\n\n`;
      else front += `${b.text}\n\n`;
    }
    const real = chapters.filter((c) => c.text.trim()).map((c) => ({ ...c, text: c.text.trim() }));
    if (front.split(/\s+/).length > 40) real.unshift({ title: "Opening", text: front.trim() });
    if (real.length) return limitLength(real);
  }
  return toChapters(blocks.map((b) => b.text).join("\n\n"));
}
