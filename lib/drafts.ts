/** Unfinished stories stay on this device until they are saved, or until somebody logs out. */
export interface Draft {
  title: string;
  text: string;
  ownWork: boolean;
}
const KEY = "voxbook-draft-";
export function keepDraft(id: string, draft: Draft | null): boolean {
  try {
    if (draft) localStorage.setItem(KEY + id, JSON.stringify(draft));
    else localStorage.removeItem(KEY + id);
    return true;
  } catch {
    return false; // no room
  }
}
export function keptDraft(id: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY + id) ?? "null");
    return d && typeof d.title === "string" && typeof d.text === "string" ? { title: d.title, text: d.text, ownWork: d.ownWork === true } : null;
  } catch {
    return null;
  }
}
export function forgetDrafts() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(KEY)) localStorage.removeItem(key);
}
