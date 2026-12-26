import { RateLimit } from "@/models/RateLimit";

/** Fixed-window counter in MongoDB, so it holds across serverless instances. True = allowed. */
export async function allow(key: string, limit: number, windowSeconds: number) {
  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const update = () =>
    RateLimit.findOneAndUpdate(
      { _id: `${key}:${window}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * windowSeconds * 1000) } },
      { upsert: true, returnDocument: "after" },
    ).lean();
  // Two first hits at once can collide on the upsert; the second try then finds the document.
  const doc = await update().catch((e) => (e?.code === 11000 ? update() : Promise.reject(e)));
  return (doc?.count ?? 1) <= limit;
}
