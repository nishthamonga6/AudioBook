"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { forgetChoices } from "@/lib/player/choices";
import { removeSaved, savedChapters } from "@/lib/player/offline";
import { Logo } from "./Logo";

/** Without a name there is no login to end: the Saved page also opens without internet. */
export function Header({ name }: { name?: string }) {
  const path = usePathname();
  const router = useRouter();
  const saved = useSyncExternalStore(savedChapters.subscribe, savedChapters.get, () => null)?.length ?? 0;
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  async function logout() {
    setError("");
    try {
      await api("/api/auth/logout", "POST");
      forgetChoices();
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
        {[["/library", "Library"], ["/upload", "Upload"], ["/saved", "Saved"]].map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="ul tap text-soft hover:text-paper aria-[current=page]:text-paper">
            {label}
          </Link>
        ))}
      </nav>
      {name !== undefined && (
        <>
          <Link href="/account" className="hidden max-w-32 truncate border-l border-line pl-7 text-soft hover:text-paper sm:block">{name}</Link>
          <button onClick={() => (saved ? dialog.current?.showModal() : logout())} className="ul tap text-soft hover:text-paper">Log out</button>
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
