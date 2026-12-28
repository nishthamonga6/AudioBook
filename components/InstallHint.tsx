"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Share, SquarePlus, X } from "lucide-react";
import { installOffer } from "./AppSetup";

const KEY = "voxbook-install-hint";

/** How to put VoxBook on the home screen. Gone once it is installed or dismissed. */
export function InstallHint({ className = "" }: { className?: string }) {
  const offer = useSyncExternalStore(installOffer.subscribe, installOffer.get, () => null);
  const [apple, setApple] = useState(false);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    // An iPad says it is a Mac, but only one of them has a touch screen.
    setApple(/iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    setHidden(installed || localStorage.getItem(KEY) === "no");
  }, []);
  if (hidden || (!apple && !offer)) return null;
  return (
    <section aria-label="Install VoxBook" className={`flex items-start gap-4 rounded-xl bg-panel p-4 text-sm ${className}`}>
      <div className="min-w-0 flex-1 leading-relaxed">
        <p className="font-medium">Use VoxBook like an app</p>
        {apple ? (
          <p className="mt-1 text-soft">
            In Safari, tap <Share size={15} aria-hidden className="inline -translate-y-0.5 text-paper" /> <span className="text-paper">Share</span>, then <SquarePlus size={15} aria-hidden className="inline -translate-y-0.5 text-paper" /> <span className="text-paper">Add to Home Screen</span>. Do this before you save chapters: the app keeps its own.
          </p>
        ) : (
          <button className="cta mt-3" onClick={() => { void offer?.prompt(); installOffer.clear(); }}>Install</button>
        )}
      </div>
      <button aria-label="Dismiss" onClick={() => { localStorage.setItem(KEY, "no"); setHidden(true); }} className="-m-2.5 grid size-11 shrink-0 place-items-center text-soft hover:text-paper"><X size={16} /></button>
    </section>
  );
}
