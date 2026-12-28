import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { AiLimit, askSmart, llmProvider, ProhibitedContent, Refused } from "@/lib/analysis/llm";
import { isMature } from "@/lib/analysis/rules";
import { aiCompanies, mayUseAi } from "@/lib/ai-consent";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { characterMap, MAX_QUESTION, mergeMap, passagesFor, recentText, type CharacterMap, type SmartAnswer as Answer, type SmartInfo, type SmartKind } from "@/lib/smart";
import { Chapter } from "@/models/Chapter";
import { SmartAnswer } from "@/models/SmartAnswer";
import { User } from "@/models/User";

export const maxDuration = 60;
const PER_DAY = 30;
const KINDS: SmartKind[] = ["recap", "ask", "relations"];
type Context = { params: Promise<{ bookId: string }> };

/** The finished chapters and nothing else, so no answer can give away what comes later. */
async function finished(userId: string, bookId: string) {
  const book = await ownedBook(userId, bookId);
  const [user, all] = await Promise.all([
    User.findById(userId).select("mature aiConsent").lean(),
    Chapter.find({ bookId: book._id, isCompleted: true }).select("title rawText narrationBlocked").sort({ chapterNumber: 1 }).lean(),
  ]);
  const read = all.filter((c) => !c.narrationBlocked && (user?.mature || book.fileType === "discover" || !isMature(c.rawText))).map((c) => ({ title: c.title, text: c.rawText }));
  return { book, user, read, skipped: all.length - read.length };
}
const keep = (id: string, userId: string, bookId: unknown, answer: unknown) =>
  SmartAnswer.updateOne({ _id: id }, { $set: { userId, bookId, answer, expiresAt: new Date(Date.now() + 90 * 86_400_000) } }, { upsert: true });
const print = (...parts: string[]) => createHash("sha256").update(parts.join("\0")).digest("base64url").slice(0, 32);

async function mapOf(userId: string, bookId: { toString(): string }, read: { title: string; text: string }[]): Promise<CharacterMap> {
  if (!read.length) return { people: [], links: [] };
  const id = `${bookId}:map:${print(...read.map((c) => c.text))}`;
  const known = await SmartAnswer.findById(id).lean();
  if (known) return known.answer as CharacterMap;
  const map = characterMap(read.map((c) => c.text));
  await keep(id, userId, bookId, map);
  return map;
}

/** What can be asked right now, and the character map, which needs no AI. */
export function GET(_req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { book, user, read, skipped } = await finished(userId, (await params).bookId);
    return NextResponse.json({
      chapters: read.length,
      skipped,
      map: await mapOf(userId, book._id, read),
      company: llmProvider() ? (await aiCompanies())[0] : null,
      allowed: mayUseAi(user),
    } satisfies SmartInfo);
  });
}

export function POST(req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const body = await readJson(req);
    const kind = KINDS.find((k) => k === body.kind);
    const question = typeof body.question === "string" ? body.question.replace(/\s+/g, " ").trim() : "";
    if (!kind || (kind === "ask" && !question)) throw new HttpError(400, "Type a question first.");
    if (question.length > MAX_QUESTION) throw new HttpError(400, `A question can have ${MAX_QUESTION} characters at most.`);
    const { book, user, read } = await finished(userId, (await params).bookId);
    if (!read.length) throw new HttpError(409, "Finish a chapter first. Only finished chapters are used, so nothing is given away.", "nothing");
    if (!llmProvider()) throw new HttpError(503, "No AI key is set up, so this part does not work yet. The book plays as always.", "no_key");
    if (!mayUseAi(user)) throw new HttpError(403, "VoxBook has not been allowed to send book text to an AI.", "ask_first");

    const map = kind === "relations" ? await mapOf(userId, book._id, read) : null;
    const text = kind === "ask" ? passagesFor(question, read) : recentText(read);
    const id = `${book._id}:${kind}:${print(question.toLowerCase(), JSON.stringify(map?.people ?? ""), ...read.map((c) => c.text))}`;
    const known = await SmartAnswer.findById(id).lean();
    if (known) return NextResponse.json(known.answer);
    if (!(await allow(`smart:${userId}`, PER_DAY, 86_400))) throw new HttpError(429, `You have used today's ${PER_DAY} AI answers. Come back tomorrow. The book plays as always.`, "limit");

    let answer: Answer;
    try {
      const said = await askSmart(kind, { title: book.title, question, people: map?.people.map((p) => p.name), text });
      if (kind === "relations") answer = { map: mergeMap(map!, said as Parameters<typeof mergeMap>[1]) };
      else if (typeof said.answer === "string" && said.answer.trim()) answer = { text: said.answer.trim().slice(0, 4000), found: said.found !== false };
      else throw new Error("The AI gave an empty answer.");
    } catch (err) {
      if (err instanceof Refused || err instanceof ProhibitedContent) throw new HttpError(422, "The AI refused to answer about this text. The book plays as always.", "refused");
      if (err instanceof AiLimit) throw new HttpError(429, "The AI has reached its own free limit. Try again later. The book plays as always.", "limit");
      console.error("smart", err instanceof Error ? err.message.slice(0, 200) : err);
      throw new HttpError(502, "The AI did not answer. Try again in a moment. The book plays as always.", "down");
    }
    await keep(id, userId, book._id, answer);
    return NextResponse.json(answer);
  });
}
