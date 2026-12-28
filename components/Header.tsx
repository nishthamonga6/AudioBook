"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/api";
import { forgetDrafts } from "@/lib/drafts";
import { forgetAsleep } from "@/lib/player/bedtime";
import { forgetChoices } from "@/lib/player/choices";
import { removeSaved, savedChapters } from "@/lib/player/offline";
import { Logo } from "./Logo";
import { usePopover } from "./usePopover";

const TOP = [["/library", "Library"], ["/discover", "Discover"]];
const MORE = [["/pick", "Pick for me"], ["/write", "Write a story"], ["/upload", "Upload"], ["/words", "My words"], ["/saved", "Saved"], ["/account", "Account"]];

/** Without a name there is no login to end: the Saved page also opens without internet. */
export function Header({ name }: { name?: string }) {
  const path = usePathname();
  const router = useRouter();
  const saved = useSyncExternalStore(savedChapters.subscribe, savedChapters.get, () => null)?.length ?? 0;
  const dialog = useRef<HTMLDialogElement>(null);
  const { open, setOpen, box } = usePopover();
  const [error, setError] = useState("");
  async function logout() {
    setError("");
    try {
      await api("/api/auth/logout", "POST");
      forgetChoices();
      forgetAsleep();
      forgetDrafts();
      await removeSaved(() => true); // the next person on this device must not find them
    } catch (err) {
      dialog.current?.showModal();
      return setError((err as Error).message);
    }
    router.replace("/auth");
    router.refresh();
  }
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center gap-5 px-5 text-sm sm:gap-7 sm:px-8">
      <Link href="/library" aria-label="VoxBook, your library" className="tap"><Logo compact={name !== undefined} /></Link>
      <nav className="ml-auto flex gap-5 sm:gap-7">
        {(name === undefined ? [...TOP, ["/saved", "Saved"]] : TOP).map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="ul tap text-soft hover:text-paper aria-[current=page]:text-paper">
            {label}
          </Link>
        ))}
      </nav>
      {name !== undefined && (
        <>
          <Link href="/account" className="hidden max-w-32 truncate border-l border-line pl-7 text-soft hover:text-paper sm:block">{name}</Link>
          <div ref={box} className="relative">
            <button onClick={() => setOpen(!open)} aria-expanded={open} className="group inline-flex min-h-11 items-center gap-1.5 text-soft hover:text-paper"><span className="ul">More</span><ChevronDown size={15} /></button>
            {open && (
              <div className="absolute right-0 top-full z-30 w-52 animate-rise rounded-xl bg-panel p-2 shadow-2xl shadow-black/60 ring-1 ring-line">
                {MORE.map(([href, label]) => (
                  <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={path === href ? "page" : undefined} className="group flex min-h-11 items-center px-3 text-soft hover:text-paper aria-[current=page]:text-paper"><span className="ul">{label}</span></Link>
                ))}
                <button onClick={() => { setOpen(false); if (saved) dialog.current?.showModal(); else void logout(); }} className="group flex min-h-11 w-full items-center border-t border-line px-3 text-soft hover:text-paper"><span className="ul">Log out</span></button>
              </div>
            )}
          </div>
          <dialog ref={dialog} aria-labelledby="logout-title" className="w-[min(24rem,calc(100vw-2.5rem))] rounded-2xl bg-raised p-6 text-paper backdrop:bg-black/65">
            <h2 id="logout-title" className="font-display text-lg font-semibold">Log out?</h2>
            {saved > 0 && <p className="mt-2 text-sm text-soft">This also removes {saved === 1 ? "the chapter" : `the ${saved} chapters`} saved on this device. Your books and your place stay in your account.</p>}
            <p role="alert" className="mt-2 text-sm text-romantic">{error}</p>
            <div className="mt-5 flex items-center justify-end gap-6 text-sm">
              <button autoFocus onClick={() => dialog.current?.close()} className="ul tap">Stay</button>
              <button onClick={logout} className="ul tap text-romantic">Log out</button>
            </div>
          </dialog>
        </>
      )}
    </header>
  );
}
