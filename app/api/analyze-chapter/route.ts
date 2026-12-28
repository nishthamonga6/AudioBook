import { NextResponse } from "next/server";
import type { Types } from "mongoose";
import { analyzeByRules, analyzeChapter, topMoods } from "@/lib/analysis";
import { askTeller, llmProvider } from "@/lib/analysis/llm";
import { isMature, needsCarefulCheck, RULES_VERSION } from "@/lib/analysis/rules";
import { toChapterData } from "@/lib/chapter-data";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { TELLER_VERSION } from "@/lib/analysis/teller";
import { saveTeller, settleTellers } from "@/lib/tellers";
import type { ChapterData, Mood, Segment } from "@/lib/types";
import { Book } from "@/models/Book";
import { Chapter } from "@/models/Chapter";
import { User } from "@/models/User";

export const maxDuration = 120;

/** Book tags follow the moods of every analysed chapter. */
async function refreshMoodTags(bookId: Types.ObjectId) {
  const rows = await Chapter.aggregate<{ _id: Mood; size: number }>([
    { $match: { bookId } },
    { $unwind: "$analyzedSegments" },
    { $group: { _id: "$analyzedSegments.mood", size: { $sum: { $strLenCP: "$analyzedSegments.text" } } } },
  ]);
  const total = rows.reduce((n, r) => n + r.size, 0);
  // topMoods only looks at lengths, so one stand-in segment per mood is enough.
  const share = rows.map((r) => ({ mood: r._id, text: "x".repeat(Math.round((r.size / total) * 1000)) }) as Segment);
  const moodTags = topMoods(share);
  if (moodTags.length) await Book.updateOne({ _id: bookId }, { $set: { moodTags } });
}

/**
 * Returns the chapter split into segments: { text, pov, mood, rate, pauseAfterMs, paragraph }[].
 * The result is saved, so each chapter costs one AI analysis. Rule-based results are upgraded
 * the next time the chapter opens after an AI key is added.
 */
export function POST(req: Request) {
  return handleUser(async ({ userId }) => {
    const { chapterId, quick } = await readJson(req);
    let { chapter, book } = await ownedChapter(userId, chapterId);
    if (!chapter.narrationBlocked && book.fileType !== "discover" && isMature(chapter.rawText) && !(await User.findById(userId).select("mature").lean())?.mature) {
      const { lastPositionSeconds } = chapter;
      return NextResponse.json({ id: chapter._id.toString(), rawText: "", lastPositionSeconds, segments: [], score: [], blocked: false, ask: true, audio: null, source: null, version: "0" } satisfies ChapterData);
    }
    if (book.tellerVersion !== TELLER_VERSION) {
      await settleTellers(book._id);
      ({ chapter, book } = await ownedChapter(userId, chapterId));
    }
    // Nobody should hear the storyteller turn into someone else, so this is settled before reading starts.
    if (quick === true && !chapter.teller && !chapter.aiRefused && !chapter.narrationBlocked && llmProvider() && (await allow(`analyze:${userId}`, 300, 86_400))) {
      const teller = await Promise.race([askTeller(chapter.rawText), new Promise<null>((r) => setTimeout(r, 7000, null))]);
      if (teller) {
        await saveTeller(chapter, teller);
        chapter = { ...chapter, teller };
      }
    }
    // Older word-rule results and older blocks are done again, because both checks have improved since.
    const recheck =
      (chapter.analysisSource === "rules" || chapter.narrationBlocked) && chapter.rulesVersion !== RULES_VERSION;
    const done = chapter.analyzedAt && !recheck && (chapter.analysisSource === "llm" || chapter.aiRefused || !llmProvider());
    if (done) {
      const missing = !chapter.teller && !chapter.aiRefused && !chapter.narrationBlocked && Boolean(llmProvider());
      if (missing && quick === true) return NextResponse.json({ ...toChapterData(chapter, book), pending: true });
      if (missing && (await allow(`analyze:${userId}`, 300, 86_400))) {
        const teller = await askTeller(chapter.rawText);
        if (teller) await saveTeller(chapter, teller);
        return NextResponse.json(toChapterData({ ...chapter, teller }, book));
      }
      return NextResponse.json(toChapterData(chapter, book));
    }
    // Quick: answer at once with the word rules (which include the safety check) and let the page ask
    // for the AI version in the background. Earlier blocks and chapters that
    // need a careful check are never skipped this way.
    if (quick === true && !done && llmProvider() && !chapter.narrationBlocked && !needsCarefulCheck(chapter.rawText)) {
      if (chapter.analyzedAt && !recheck) return NextResponse.json({ ...toChapterData(chapter, book), pending: true });
      const rough = analyzeByRules(chapter.rawText);
      const update = {
        analyzedSegments: rough.segments,
        analysisSource: rough.source,
        analyzedAt: new Date(),
        rulesVersion: RULES_VERSION,
        narrationBlocked: rough.blocked,
      };
      await Chapter.updateOne({ _id: chapter._id }, { $set: update }, { runValidators: true });
      return NextResponse.json({ ...toChapterData({ ...chapter, ...update }, book), pending: !rough.blocked });
    }
    if (!(await allow(`analyze:${userId}`, 300, 86_400))) {
      throw new HttpError(429, "You have reached today's limit for new chapters. Come back tomorrow.");
    }

    const [result, teller] = await Promise.all([analyzeChapter(chapter.rawText, chapter.teller), chapter.teller ?? askTeller(chapter.rawText)]);
    // The AI blocked this before and could not be reached now: keep the block and ask again next time.
    if (chapter.narrationBlocked && chapter.analysisSource === "llm" && result.source === "rules") {
      return NextResponse.json(toChapterData(chapter, book));
    }
    if (result.refused) await Chapter.updateOne({ _id: chapter._id }, { $set: { aiRefused: true } });
    // Same rules, same result: keep the old version so cached audio stays usable.
    if (chapter.analyzedAt && !recheck && result.source === "rules") {
      return NextResponse.json({ ...toChapterData(chapter, book), notice: result.notice });
    }
    const update = {
      analyzedSegments: result.segments,
      analysisSource: result.source,
      analyzedAt: new Date(),
      rulesVersion: RULES_VERSION,
      narrationBlocked: result.blocked,
      aiRefused: Boolean(result.refused),
      ...(teller ? { teller } : {}),
    };
    await Chapter.updateOne({ _id: chapter._id }, { $set: update }, { runValidators: true });
    if (teller && !chapter.teller) await saveTeller(chapter, teller);
    if (!result.blocked) await refreshMoodTags(chapter.bookId);
    return NextResponse.json({ ...toChapterData({ ...chapter, ...update }, book), notice: result.notice });
  });
}
