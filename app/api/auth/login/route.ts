import { NextResponse } from "next/server";
import { checkPassword, startSession } from "@/lib/auth";
import { handle, HttpError, readJson } from "@/lib/http";
import { clientIp } from "@/lib/ip";
import { allow } from "@/lib/rate-limit";
import { User } from "@/models/User";

export function POST(req: Request) {
  return handle(async () => {
    const body = await readJson(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const allowed =
      (await allow(`login:${clientIp(req)}`, 50, 900)) && (await allow(`login:${email.slice(0, 254)}`, 10, 900));
    if (!allowed) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");

    const user = await User.findOne({ email }).lean();
    const ok = await checkPassword(password, user?.passwordHash);
    if (!user || !ok) throw new HttpError(401, "Email or password is wrong.");
    await startSession({ userId: user._id.toString(), name: user.name });
    return NextResponse.json({ ok: true });
  });
}
