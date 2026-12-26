/** Vercel sets x-forwarded-for itself, so the first entry can be trusted there. */
export const clientIp = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
