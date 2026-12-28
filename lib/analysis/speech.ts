import type { Segment } from "../types";

const cache = new WeakMap<object, boolean[]>();

/** Which lines are spoken by a character. A long quote is cut into several lines, and all of them count. */
export function speech(segments: Pick<Segment, "text" | "paragraph">[]): boolean[] {
  const known = cache.get(segments);
  if (known) return known;
  let open = false;
  let paragraph = -1;
  const out = segments.map((s) => {
    if (s.paragraph !== paragraph) (open = false), (paragraph = s.paragraph);
    const spoken = open || /^[“"«]/.test(s.text);
    for (const c of s.text) {
      if (c === "“" || c === "«") open = true;
      else if (c === "”" || c === "»") open = false;
      else if (c === '"') open = !open;
    }
    return spoken;
  });
  cache.set(segments, out);
  return out;
}
