import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/** Vercel gives every update its own frozen address. Whoever opens one is sent to the address that stays up to date. */
function realAddress(req: NextRequest) {
  const real = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const host = req.headers.get("host") ?? "";
  if (process.env.VERCEL_ENV !== "production" || !real || host === real || !host.endsWith(".vercel.app")) return null;
  return new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${real}`);
}

export async function proxy(req: NextRequest) {
  const real = realAddress(req);
  if (real) return NextResponse.redirect(real);
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (req.nextUrl.pathname === "/saved") return NextResponse.next(); // opens without a login
  const onAuth = req.nextUrl.pathname.startsWith("/auth");
  if (onAuth && session) return NextResponse.redirect(new URL("/library", req.url));
  if (!onAuth && !session) return NextResponse.redirect(new URL("/auth", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/", "/auth", "/upload", "/library/:path*", "/saved", "/account", "/discover", "/words", "/pick", "/write"] };
