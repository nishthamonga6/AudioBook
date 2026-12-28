import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isBlank, type MarkData } from "@/lib/marks";

/** The marks of one book. Changes show at once and are stored behind the scenes. */
export function useMarks(bookId: string, off = false) {
  const [marks, setMarks] = useState<MarkData[] | null>(null);
  const [error, setError] = useState("");
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const load = useCallback(
    () => api<{ marks: MarkData[] }>(`/api/marks?book=${bookId}`, "GET").then((r) => setMarks(r.marks)),
    [bookId],
  );
  const reload = useCallback(() => {
    setError("");
    load().catch(() => setError("Your notes did not load."));
  }, [load]);
  useEffect(() => {
    if (!off) reload();
  }, [off, reload]);

  const save = useCallback((mark: MarkData) => {
    setError("");
    setMarks((list) => {
      const others = (list ?? []).filter((m) => m.chapterId !== mark.chapterId || m.line !== mark.line);
      return isBlank(mark) ? others : [...others, mark];
    });
    const { chapterId, line, bookmarked, color, note } = mark;
    // One after the other, so two quick taps cannot arrive in the wrong order.
    const sent = saving.current.then(() => api("/api/marks", "PUT", { chapterId, line, bookmarked, color, note }));
    saving.current = sent.catch(() => {});
    return sent.then(() => true, (e: Error) => {
      setError(`That was not saved. ${e.message}`);
      void load().catch(() => {}); // show what is really stored
      return false;
    });
  }, [load]);
  return { marks, error, save, reload };
}
