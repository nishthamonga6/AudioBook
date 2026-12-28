import type { NarrationEngine } from "./engine";

interface Showing {
  title: string;
  book: string;
  /** The cover on the page, which is drawn again as a picture. */
  cover: HTMLElement | null;
}
type Turn = { previous: (() => void) | null; next: (() => void) | null };

/** Draws the book's cover into a square picture, because lock screens cannot show a drawing made of page elements. */
async function picture(cover: HTMLElement) {
  const art = cover.querySelector("svg")!;
  const words = cover.querySelector("p")!;
  const size = 512;
  const width = Math.round((size * 2) / 3);
  const left = (size - width) / 2;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#101114";
  c.fillRect(0, 0, size, size);
  c.fillStyle = getComputedStyle(art.parentElement!).backgroundColor;
  c.fillRect(left, 0, width, size);

  const copy = art.cloneNode(true) as SVGElement;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(size));
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();
  c.drawImage(img, left, 0, width, size);

  const style = getComputedStyle(words);
  const text = words.textContent ?? "";
  const px = width * (text.length > 44 ? 0.095 : 0.13);
  await document.fonts.ready;
  c.font = `700 ${px}px ${style.fontFamily}`;
  c.fillStyle = style.color;
  c.textBaseline = "top";
  const lines = [""];
  for (const word of text.split(/\s+/)) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (lines.at(-1) && c.measureText(longer).width > width * 0.82) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  lines.slice(0, 5).forEach((line, i) => c.fillText(line, left + width * 0.09, width * 0.09 + i * px * 1.05, width * 0.82));
  return canvas.toDataURL("image/png");
}

/**
 * Title, cover and buttons on the lock screen, in the notification area and on headphones. Only voices that play as
 * sound files can have them: the device's own Basic voice is not something a lock screen knows about.
 */
export function showOnLockScreen(engine: NarrationEngine, { title, book, cover }: Showing, turn: Turn) {
  const session = typeof navigator === "undefined" ? undefined : navigator.mediaSession;
  if (!session || typeof MediaMetadata === "undefined") return;
  let live = true;
  let shown = false;
  let src = "";
  if (cover) void picture(cover).then((made) => { if (live) { src = made; if (shown) describe(); } }, () => {});

  const describe = () => {
    session.metadata = new MediaMetadata({
      title,
      artist: book,
      album: "VoxBook",
      artwork: src ? [{ src, sizes: "512x512", type: "image/png" }] : [{ src: "/icons/512.png", sizes: "512x512", type: "image/png" }],
    });
  };
  const on = (action: MediaSessionAction, run: MediaSessionActionHandler | null) => {
    try {
      session.setActionHandler(action, run);
    } catch {} // this browser does not know the button
  };
  const buttons = () => {
    on("play", () => { if (engine.state.status !== "playing") engine.play(); });
    on("pause", () => engine.pause());
    on("seekbackward", (d) => engine.goTo(engine.clock.at - (d.seekOffset || 15)));
    on("seekforward", (d) => engine.goTo(engine.clock.at + (d.seekOffset || 15)));
    on("seekto", (d) => { if (d.seekTime !== undefined) engine.goTo(d.seekTime); });
    // Apple shows either these or the 15 second buttons, and skipping is what a listener needs most.
    if (/Mac|iPhone|iPad/.test(navigator.userAgent)) return;
    on("previoustrack", () => turn.previous?.());
    on("nexttrack", () => turn.next?.());
  };
  const clear = (keepTitle = false) => {
    shown = false;
    if (!keepTitle) session.metadata = null;
    session.playbackState = "none";
    for (const a of ["play", "pause", "seekbackward", "seekforward", "seekto", "previoustrack", "nexttrack"] as const) on(a, null);
  };

  let last = "";
  const update = () => {
    const { status, provider, index, speed } = engine.state;
    // Lock screens count along by themselves, so they only need to hear about changes.
    const now = `${status} ${provider} ${index} ${speed}`;
    if (now === last) return;
    last = now;
    if (provider === "browser") return shown ? clear() : undefined;
    if (status === "idle") return;
    if (!shown) {
      shown = true;
      describe();
      buttons();
    }
    session.playbackState = status === "playing" || status === "loading" ? "playing" : "paused";
    const { at, total } = engine.clock;
    if (total > 0) {
      try {
        session.setPositionState({ duration: total, playbackRate: speed, position: Math.min(at, total) });
      } catch {}
    }
  };
  const stop = engine.subscribe(update);
  update();
  return () => {
    live = false;
    stop();
    // After the end the next chapter takes over straight away, so the title stays up in between.
    clear(engine.state.status === "ended");
  };
}
