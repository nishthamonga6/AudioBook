"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-content-center gap-3 px-6 text-center">
      <h1 className="font-display text-3xl font-semibold">This page did not load</h1>
      <p className="max-w-sm text-soft">The database may be out of reach. Your books are safe.</p>
      <button onClick={reset} className="cta mx-auto mt-3">Try again</button>
    </main>
  );
}
