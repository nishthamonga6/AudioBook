import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which build is online, so that pages left open know when they are out of date. */
export function GET() {
  return NextResponse.json({ build: process.env.BUILD_STAMP }, { headers: { "Cache-Control": "no-store" } });
}
