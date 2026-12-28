import { NextResponse } from "next/server";
import { choicesOf, personList, settleCharacters } from "@/lib/full-cast";
import { handleUser, HttpError, ownedBook, readJson } from "@/lib/http";
import { cleanCast, fullCast, isVoice, recast } from "@/lib/player/cast";
import { VOICE_TYPES } from "@/lib/player/choose";
import { allow } from "@/lib/rate-limit";
import { Book } from "@/models/Book";
import { User } from "@/models/User";

const voiceOf = async (userId: string) => (await User.findById(userId).select("voice").lean())?.voice;

/** The voices of one book, the same for every device. */
export function GET(req: Request) {
  return handleUser(async ({ userId }) => {
    const book = await ownedBook(userId, new URL(req.url).searchParams.get("book"));
    return NextResponse.json(choicesOf(book, await voiceOf(userId)));
  });
}

/**
 * Changes them. `first` comes from a computer opening the book: it fixes the voices as they are, may bring the male
 * voice that computer remembered from before there was an account setting, and never overwrites an earlier choice.
 */
export function PATCH(req: Request) {
  return handleUser(async ({ userId }) => {
    const body = await readJson(req);
    const book = await ownedBook(userId, body.bookId);
    const asked = body.cast && typeof body.cast === "object" ? Object.keys(body.cast) : [];
    const change = cleanCast(body.cast);
    const type = VOICE_TYPES.find((t) => t === body.type);
    const first = body.first === true;
    if (Object.keys(change).length !== asked.length || (body.type !== undefined && !type) || (!asked.length && !type && !first && body.full === undefined && body.person === undefined)) {
      throw new HttpError(400, "That voice does not exist.");
    }
    if (!(await allow(`voices:${userId}`, 600, 3600))) throw new HttpError(429, "That is a lot of changes. Try again in an hour.");

    const voice = await voiceOf(userId);
    if (typeof body.full === "boolean") {
      if (body.full && !book.characters) await settleCharacters(book._id, fullCast(book.cast, voice?.man));
      await Book.updateOne({ _id: book._id, userId }, { $set: { fullCast: body.full } });
    }
    if (body.person !== undefined) {
      const { name, voice: id } = (body.person ?? {}) as { name?: unknown; voice?: unknown };
      if (!isVoice(id) || !personList(book).some((p) => p.name === name)) throw new HttpError(400, "That voice does not exist.");
      await Book.updateOne({ _id: book._id, userId }, { $set: { "characters.$[one].voice": id } }, { arrayFilters: [{ "one.name": name }] });
    }
    let cast = fullCast(book.cast, voice?.man);
    if (first && voice?.man) delete change.man;
    if (first ? !book.cast : asked.length) {
      cast = recast(cast, change);
      // With `first`, another device may have been quicker in the meantime.
      await Book.updateOne({ _id: book._id, userId, ...(first ? { cast: { $exists: false } } : {}) }, { $set: { cast } });
    }
    const account = { ...(type ? { "voice.type": type } : {}), ...(change.man ? { "voice.man": cast.man } : {}) };
    if (Object.keys(account).length) await User.updateOne({ _id: userId }, { $set: account });
    return NextResponse.json(choicesOf(await ownedBook(userId, body.bookId), await voiceOf(userId)));
  });
}
