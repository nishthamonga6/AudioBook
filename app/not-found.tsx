import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center gap-3 px-6 text-center">
      <h1 className="font-display text-3xl font-semibold">This page is not on the shelf</h1>
      <p className="text-soft">The book may have been deleted, or the link is wrong.</p>
      <Link href="/library" className="ul tap mx-auto mt-2">Go to your library</Link>
    </main>
  );
}
