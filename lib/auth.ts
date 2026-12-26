import "server-only";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_SECONDS, signSession, verifySession, type Session } from "./session";

export const hashPassword = (password: string) => bcrypt.hash(password, 12);

// Compared against when the email is unknown, so both cases take equally long.
const DUMMY_HASH = bcrypt.hashSync("no-such-user", 12);
export const checkPassword = (password: string, hash: string | undefined) =>
  bcrypt.compare(password, hash ?? DUMMY_HASH);

export async function startSession(session: Session) {
  (await cookies()).set(SESSION_COOKIE, await signSession(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession() {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** For pages: sends visitors without a session to /auth. */
export async function requireSession() {
  return (await getSession()) ?? redirect("/auth");
}
