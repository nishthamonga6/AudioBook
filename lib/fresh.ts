import { maker } from "./player/maker";
import { speaker } from "./player/speaker";

const KEY = "voxbook-reloaded-for";

/** Never in the middle of listening, recording or writing. */
const busy = () =>
  !speaker().paused ||
  (typeof speechSynthesis !== "undefined" && speechSynthesis.speaking) ||
  maker.get().queue.length > 0 ||
  Boolean(document.querySelector("[role=dialog], dialog[open], form")) ||
  location.pathname.startsWith("/upload") ||
  location.pathname.startsWith("/together");

/**
 * Loads the newest VoxBook when this page is older than the one online. A tab or a home screen app can stay open for
 * days and would otherwise keep the old voices.
 */
export async function stayFresh() {
  if (document.visibilityState !== "visible" || busy()) return;
  const res = await fetch("/api/version", { cache: "no-store" }).catch(() => null);
  const build = res?.ok ? ((await res.json().catch(() => null))?.build as string | undefined) : undefined;
  if (!build || build === process.env.BUILD_STAMP || busy()) return;
  if (sessionStorage.getItem(KEY) === build) return; // once is enough, never in circles
  sessionStorage.setItem(KEY, build);
  location.reload();
}
