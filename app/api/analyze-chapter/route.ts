import { NextResponse } from "next/server";
import type { Types } from "mongoose";
import { analyzeByRules, analyzeChapter, topMoods } from "@/lib/analysis";
import { askTeller, LABEL_VERSION, llmProvider } from "@/lib/analysis/llm";
import { mayUseAi } from "@/lib/ai-consent";
import { isMature, needsCarefulCheck, RULES_VERSION } from "@/lib/analysis/rules";
import { toChapterData } from "@/lib/chapter-data";
import { handleUser, HttpError, ownedChapter, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { guessTeller, TELLER_VERSION } from "@/lib/analysis/teller";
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

/** A recording keeps the voices it was made with. When the new labels cast the lines differently, it has to be made again. */
function recast(before: { pov: string; feel?: string | null }[], after: Segment[]) {
  const changed = after.filter((s, i) => s.pov !== before[i]?.pov || s.feel !== before[i]?.feel).length;
  return before.length !== after.length || changed > after.length * 0.05;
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
    const user = await User.findById(userId).select("mature aiConsent").lean();
    // Without a yes no text leaves VoxBook, and the word rules do all the work.
    const ai = Boolean(llmProvider()) && mayUseAi(user);
    const answer = (data: ChapterData) => NextResponse.json(data.blocked && data.source !== "llm" && llmProvider() && !ai ? { ...data, needsAi: true } : data);
    if (!chapter.narrationBlocked && book.fileType !== "discover" && isMature(chapter.rawText) && !user?.mature) {
      const { lastPositionSeconds } = chapter;
      return NextResponse.json({ id: chapter._id.toString(), rawText: "", lastPositionSeconds, segments: [], score: [], blocked: false, ask: true, audio: null, source: null, version: "0" } satisfies ChapterData);
    }
    if (book.tellerVersion !== TELLER_VERSION) {
      await settleTellers(book._id);
      ({ chapter, book } = await ownedChapter(userId, chapterId));
    }
    // Nobody should hear the storyteller turn into someone else, so this is settled before reading starts.
    if (quick === true && !chapter.teller && !chapter.aiRefused && !chapter.narrationBlocked && ai && (await allow(`analyze:${userId}`, 300, 86_400))) {
      const teller = await Promise.race([askTeller(chapter.rawText), new Promise<null>((r) => setTimeout(r, 7000, null))]);
      if (teller) {
        await saveTeller(chapter, teller);
        chapter = { ...chapter, teller };
      }
    }
    // Older word-rule results and older blocks are done again, because both checks have improved since.
    const recheck =
      (chapter.analysisSource === "rules" || chapter.narrationBlocked) && chapter.rulesVersion !== RULES_VERSION;
    // The AI is asked for more than it used to be, once per chapter. A block stays as it is.
    const labelled = chapter.labelVersion === LABEL_VERSION || (chapter.narrationBlocked && chapter.analysisSource === "llm");
    const done = chapter.analyzedAt && !recheck && (!ai || (labelled && (chapter.analysisSource === "llm" || chapter.aiRefused)));
    if (done) {
      const missing = !chapter.teller && !chapter.aiRefused && !chapter.narrationBlocked && ai;
      if (missing && quick === true) return answer({ ...toChapterData(chapter, book), pending: true });
      if (missing && (await allow(`analyze:${userId}`, 300, 86_400))) {
        const teller = await askTeller(chapter.rawText);
        if (teller) await saveTeller(chapter, teller);
        return answer(toChapterData({ ...chapter, teller }, book));
      }
      return answer(toChapterData(chapter, book));
    }
    // Quick: answer at once with the word rules (which include the safety check) and let the page ask
    // for the AI version in the background. Earlier blocks and chapters that
    // need a careful check are never skipped this way.
    if (quick === true && !done && ai && !chapter.narrationBlocked && !needsCarefulCheck(chapter.rawText)) {
      if (chapter.analyzedAt && !recheck) return answer({ ...toChapterData(chapter, book), pending: true });
      const rough = analyzeByRules(chapter.rawText, chapter.teller ?? guessTeller(chapter.rawText));
      const update = {
        analyzedSegments: rough.segments,
        analysisSource: rough.source,
        analyzedAt: new Date(),
        rulesVersion: RULES_VERSION,
        narrationBlocked: rough.blocked,
      };
      await Chapter.updateOne({ _id: chapter._id }, { $set: update }, { runValidators: true });
      return answer({ ...toChapterData({ ...chapter, ...update }, book), pending: !rough.blocked });
    }
    if (!(await allow(`analyze:${userId}`, 300, 86_400))) {
      throw new HttpError(429, "You have reached today's limit for new chapters. Come back tomorrow.");
    }

    const teller = chapter.teller ?? (ai ? await askTeller(chapter.rawText) : null);
    const result = await analyzeChapter(chapter.rawText, teller ?? guessTeller(chapter.rawText), ai);
    // The AI blocked this before and could not be reached now: keep the block and ask again next time.
    if (chapter.narrationBlocked && chapter.analysisSource === "llm" && result.source === "rules") {
      return answer(toChapterData(chapter, book));
    }
    if (result.refused) await Chapter.updateOne({ _id: chapter._id }, { $set: { aiRefused: true, labelVersion: LABEL_VERSION } });
    // Same rules, same result: keep the old version so cached audio stays usable.
    if (chapter.analyzedAt && !recheck && result.source === "rules") {
      return answer({ ...toChapterData(chapter, book), notice: result.notice });
    }
    const update = {
      analyzedSegments: result.segments,
      analysisSource: result.source,
      analyzedAt: new Date(),
      rulesVersion: RULES_VERSION,
      narrationBlocked: result.blocked,
      aiRefused: Boolean(result.refused),
      ...(result.complete || result.refused ? { labelVersion: LABEL_VERSION } : {}),
      ...(teller ? { teller } : {}),
    };
    const audio = chapter.audio?.make && recast(chapter.analyzedSegments, result.segments) ? { "audio.made": "relabelled" } : {};
    await Chapter.updateOne({ _id: chapter._id }, { $set: { ...update, ...audio } }, { runValidators: true });
    if (chapter.audio && "audio.made" in audio) chapter = { ...chapter, audio: { ...chapter.audio, made: "relabelled" } };
    if (teller && !chapter.teller) await saveTeller(chapter, teller);
    if (!result.blocked) await refreshMoodTags(chapter.bookId);
    return answer({ ...toChapterData({ ...chapter, ...update }, book), notice: result.notice });
  });
}
