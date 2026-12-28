import { NextResponse } from "next/server";
import { handleUser, HttpError, readJson } from "@/lib/http";
import { User } from "@/models/User";

/** The account's own settings. */
export function PATCH(req: Request) {
  return handleUser(async ({ userId }) => {
    const { mature, aiConsent } = await readJson(req);
    if (typeof aiConsent === "boolean") {
      await User.updateOne({ _id: userId }, { $set: { aiConsent, aiConsentAt: new Date() } });
      return NextResponse.json({ aiConsent });
    }
    if (typeof mature !== "boolean") throw new HttpError(400, "Nothing to save.");
    await User.updateOne({ _id: userId }, mature ? { $set: { mature, matureAt: new Date() } } : { $set: { mature }, $unset: { matureAt: 1 } });
    return NextResponse.json({ mature });
  });
}
