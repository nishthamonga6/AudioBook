import { SignJWT, jwtVerify } from "jose";

// No Node or database imports here: proxy.ts uses this file too.
export const SESSION_COOKIE = "voxbook_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

export interface Session {
  userId: string;
  name: string;
}

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters. Run: openssl rand -base64 48");
  }
  return new TextEncoder().encode(value);
}

export function signSession(session: Session) {
  return new SignJWT({ name: session.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  const key = secret(); // outside the try: a missing secret must be loud, not "logged out"
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.sub ? { userId: payload.sub, name: String(payload.name ?? "") } : null;
  } catch {
    return null;
  }
}
