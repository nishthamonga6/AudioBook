import { NextResponse } from "next/server";
import { define } from "@/lib/dictionary";
import { handleUser, HttpError } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { lookupForm } from "@/lib/words";
import { Word } from "@/models/Definition";

export const maxDuration = 60;

/** The meaning of one word, and whether it is on the reader's list. */
export function GET(req: Request) {
  return handleUser(async ({ userId }) => {
    const word = lookupForm(new URL(req.url).searchParams.get("word"));
    if (!word) throw new HttpError(400, "That is not a word the dictionary can look up.");
    if (!(await allow(`dictionary:${userId}`, 300, 3600))) throw new HttpError(429, "That is a lot of words. Try again in an hour.");
    const found = await define(word);
    if (!found) throw new HttpError(404, "The dictionary does not know this word. It may be a name.", "unknown");
    const saved = await Word.findOne({ userId, word: found.word }).select("_id").lean();
    return NextResponse.json({ ...found, savedId: saved?._id.toString() ?? null });
  });
}
