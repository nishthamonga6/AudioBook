import { NextResponse } from "next/server";
import { toChapterData } from "@/lib/chapter-data";
import { handleUser, HttpError, ownedChapter } from "@/lib/http";
import { mayUseAi } from "@/lib/ai-consent";
import { allow } from "@/lib/rate-limit";
import { hasElevenLabs, synthesize, TtsError } from "@/lib/tts/elevenlabs";
import { User } from "@/models/User";

export const maxDuration = 60;

/**
 * GET ?chapterId=&segment=&v= returns the MP3 for one analysed segment.
 * The text is read from the database, so this can only ever voice the user's own books.
 * It is a GET so the browser caches clips and a replay costs nothing.
 */
export function GET(req: Request) {
  return handleUser(async ({ userId }) => {
    if (!hasElevenLabs()) throw new HttpError(501, "No voice service is set up.", "use_browser_voice");
    if (!mayUseAi(await User.findById(userId).select("aiConsent").lean())) throw new HttpError(403, "You have not allowed VoxBook to send book text to ElevenLabs.", "use_browser_voice");
    const query = new URL(req.url).searchParams;
    const { chapter, book } = await ownedChapter(userId, query.get("chapterId"));
    const index = Number(query.get("segment") ?? NaN);
    const lines = toChapterData(chapter, book).segments; // the same directions the page follows
    const segment = lines[index];
    if (!segment || chapter.narrationBlocked) throw new HttpError(404, "There is nothing to read there.");
    if (!(await allow(`tts:${userId}`, 3000, 86_400))) {
      throw new HttpError(429, "Today's studio voice limit is used up.", "use_browser_voice");
    }
    try {
      const audio = await synthesize(segment, {
        previous: lines[index - 1]?.text,
        next: lines[index + 1]?.text,
      });
      return new NextResponse(audio, {
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=2592000, immutable" },
      });
    } catch (err) {
      console.error(err);
      const quota = err instanceof TtsError && /quota|credit/.test(err.reason);
      const badKey = err instanceof TtsError && err.status === 401 && !quota;
      throw new HttpError(
        502,
        quota ? "ElevenLabs credits are used up." : badKey ? "ElevenLabs did not accept the API key." : "ElevenLabs did not answer.",
        "use_browser_voice",
      );
    }
  });
}
