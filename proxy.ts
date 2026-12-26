import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export async function proxy(req: NextRequest) {
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const onAuth = req.nextUrl.pathname.startsWith("/auth");
  if (onAuth && session) return NextResponse.redirect(new URL("/library", req.url));
  if (!onAuth && !session) return NextResponse.redirect(new URL("/auth", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/", "/auth", "/upload", "/library/:path*"] };
