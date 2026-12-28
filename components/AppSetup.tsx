"use client";
import { useEffect } from "react";
import { syncProgress } from "@/lib/player/offline";

/** Chrome's own offer to install the app. It comes once, early, so it is kept until somebody wants it. */
export interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
}
let offer: InstallOffer | null = null;
const listeners = new Set<() => void>();
const tell = (next: InstallOffer | null) => {
  offer = next;
  listeners.forEach((fn) => fn());
};
export const installOffer = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get: () => offer,
  clear: () => tell(null),
};

/** Runs once on every page: offline support, and sending on what was listened to without internet. */
export function AppSetup() {
  useEffect(() => {
    const onOffer = (e: Event) => {
      e.preventDefault();
      tell(e as InstallOffer);
    };
    const gone = () => tell(null);
    const sync = () => void syncProgress().catch(() => {});
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", gone);
    window.addEventListener("online", sync);
    sync();
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => reg.active?.postMessage("refresh")) // a new version of the app may be online
        .catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", gone);
      window.removeEventListener("online", sync);
    };
  }, []);
  return null;
}
