export const MARK_COLORS = ["yellow", "pink", "blue", "green"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];
export const MAX_NOTE = 2000;

export interface MarkState {
  bookmarked: boolean;
  color: MarkColor | null;
  note: string;
}
export interface MarkData extends MarkState {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  line: number;
  quote: string;
}
export const BLANK: MarkState = { bookmarked: false, color: null, note: "" };
export const isBlank = (m: MarkState) => !m.bookmarked && !m.color && !m.note.trim();
export const inOrder = (a: MarkData, b: MarkData) => a.chapterNumber - b.chapterNumber || a.line - b.line;

/** Marks per chapter, in reading order. */
export function byChapter(marks: MarkData[]) {
  const groups: { id: string; title: string; marks: MarkData[] }[] = [];
  for (const m of [...marks].sort(inOrder)) {
    if (groups.at(-1)?.id !== m.chapterId) groups.push({ id: m.chapterId, title: m.chapterTitle, marks: [] });
    groups.at(-1)!.marks.push(m);
  }
  return groups;
}

/** The book's own words must not turn into formatting. */
const plain = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[\\`*_[\]<>#|]/g, "\\$&");

export function toMarkdown(title: string, marks: MarkData[], day: string) {
  const out = [`# ${plain(title)}`, `${marks.length} ${marks.length === 1 ? "note" : "notes"} from VoxBook, ${day}`];
  for (const chapter of byChapter(marks)) {
    out.push(`## ${plain(chapter.title)}`);
    for (const m of chapter.marks) {
      out.push(`> ${plain(m.quote)}`);
      const kinds = [m.bookmarked && "Bookmark", m.color && `${m.color[0].toUpperCase()}${m.color.slice(1)} highlight`].filter(Boolean);
      if (kinds.length) out.push(`*${kinds.join(", ")}*`);
      if (m.note.trim()) out.push(`**Note:** ${m.note.trim()}`);
    }
  }
  return `${out.join("\n\n")}\n`;
}
