import { NextResponse } from "next/server";
import { hashPassword, startSession } from "@/lib/auth";
import { handle, HttpError, readJson } from "@/lib/http";
import { clientIp } from "@/lib/ip";
import { allow } from "@/lib/rate-limit";
import { User } from "@/models/User";

export function POST(req: Request) {
  return handle(async () => {
    const body = await readJson(req);
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!name || name.length > 60) throw new HttpError(400, "Tell us your name (60 characters at most).");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, "That email address does not look right.");
    }
    if (password.length < 8) throw new HttpError(400, "Use at least 8 characters for your password.");
    // bcrypt ignores everything after 72 bytes, so refuse instead of silently cutting.
    if (Buffer.byteLength(password) > 72) throw new HttpError(400, "That password is too long (72 bytes at most).");
    if (body.adult !== "yes") throw new HttpError(400, "VoxBook is only for people who are 18 or older.");
    if (!(await allow(`signup:${clientIp(req)}`, 20, 3600))) {
      throw new HttpError(429, "Too many sign-ups from here. Try again in an hour.");
    }

    await User.init(); // makes sure the unique email index exists first
    const user = await User.create({ name, email, passwordHash: await hashPassword(password), adultConfirmedAt: new Date() }).catch((err) => {
      if (err?.code === 11000) throw new HttpError(409, "That email already has an account. Log in instead.");
      throw err;
    });
    await startSession({ userId: user._id.toString(), name });
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}
