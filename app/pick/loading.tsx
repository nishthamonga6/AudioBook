export default function Loading() {
  return (
    <div role="status" aria-label="Looking through your books" className="mx-auto max-w-3xl space-y-5 px-5 pt-24 sm:px-8">
      {[40, 100, 100, 70].map((w, i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-panel" style={{ width: `${w}%` }} />)}
    </div>
  );
}
