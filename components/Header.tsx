"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Logo } from "./Logo";

export function Header({ name }: { name: string }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await api("/api/auth/logout", "POST").catch(() => {});
    router.replace("/auth");
    router.refresh();
  }
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center gap-5 px-5 text-sm sm:gap-7 sm:px-8">
      <Link href="/library" aria-label="VoxBook, your library"><Logo /></Link>
      <nav className="ml-auto flex gap-5 sm:gap-7">
        {[["/library", "Library"], ["/upload", "Upload"]].map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="ul text-soft hover:text-paper aria-[current=page]:text-paper">
            {label}
          </Link>
        ))}
      </nav>
      <span className="hidden max-w-32 truncate border-l border-line pl-7 text-soft sm:block">{name}</span>
      <button onClick={logout} className="ul text-soft hover:text-paper">Log out</button>
    </header>
  );
}
