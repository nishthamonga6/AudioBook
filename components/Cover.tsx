const PALETTES = [
  ["#ff5d3b", "#ffd166", "#2b1640"],
  ["#1f6f5c", "#f6d365", "#f4efe1"],
  ["#3d5af1", "#ff9ebb", "#f7f3e8"],
  ["#e8436e", "#ffc145", "#fff3e4"],
  ["#f2b632", "#d7432e", "#1c2541"],
  ["#5b2a86", "#ff8c61", "#ffe8c9"],
  ["#0f7ea3", "#ffdb5c", "#0b2239"],
  ["#c9e265", "#1c3d2e", "#ff6f59"],
];

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return Math.imul(h, 2246822507) >>> 0;
}

function Art({ kind, a, b }: { kind: number; a: string; b: string }) {
  switch (kind) {
    case 0: // sun over water
      return (
        <>
          <circle cx="100" cy="196" r="62" fill={a} />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="0" y={206 + i * 20} width="200" height={5 + i * 3} fill={b} />)}
        </>
      );
    case 1: // ripples
      return <>{[120, 96, 72, 48, 24].map((r, i) => <circle key={r} cx="200" cy="300" r={r * 1.5} fill={i % 2 ? b : a} />)}</>;
    case 2: // hills
      return (
        <>
          <circle cx="150" cy="150" r="24" fill={a} />
          <path d="M0 236Q50 176 104 224T200 200V300H0Z" fill={b} />
          <path d="M0 268Q64 226 120 262T200 248V300H0Z" fill={a} />
        </>
      );
    case 3: // sound bars
      return <>{[44, 92, 132, 70, 112, 54, 86].map((h, i) => <rect key={i} x={14 + i * 25} y={278 - h} width="17" height={h} rx="8.5" fill={i % 3 ? a : b} />)}</>;
    case 4: // quarter tiles
      return (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const x = (i % 4) * 50;
            const y = 200 + Math.floor(i / 4) * 50;
            return <path key={i} d={i % 3 ? `M${x} ${y}h50a50 50 0 0 1-50 50Z` : `M${x + 50} ${y + 50}h-50a50 50 0 0 1 50-50Z`} fill={i % 2 ? a : b} />;
          })}
        </>
      );
    default: // flower
      return (
        <g transform="translate(118 222)">
          {[0, 45, 90, 135].map((r) => <ellipse key={r} rx="78" ry="21" fill={a} transform={`rotate(${r})`} />)}
          <circle r="21" fill={b} />
        </g>
      );
  }
}

/** A poster drawn from the title, so every book gets its own cover and keeps it. */
export function Cover({ title, className = "" }: { title: string; className?: string }) {
  const h = hash(title.trim().toLowerCase());
  const [bg, a, b] = PALETTES[h % PALETTES.length];
  const long = title.length > 44;
  const light = ["#f2b632", "#c9e265"].includes(bg);
  return (
    <div className={`@container relative aspect-[2/3] overflow-hidden rounded-[6px] ${className}`} style={{ background: bg }} aria-hidden>
      <svg viewBox="0 0 200 300" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMax slice">
        <Art kind={(h >>> 8) % 6} a={a} b={b} />
      </svg>
      <p
        className={`relative line-clamp-5 px-[9%] pt-[9%] font-display font-bold leading-[1.02] tracking-tight [overflow-wrap:anywhere] ${long ? "text-[9.5cqw]" : "text-[13cqw]"}`}
        style={{ color: light ? "#16130d" : "#fffaf0" }}
      >
        {title || "Your title"}
      </p>
    </div>
  );
}
