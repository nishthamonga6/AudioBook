/** Four sound bars. They move only while something is speaking. */
export function Wave({ active, className = "h-3" }: { active: boolean; className?: string }) {
  return (
    <span aria-hidden className={`inline-flex items-center gap-[2px] ${className}`}>
      {[0.5, 1, 0.7, 0.35].map((h, i) => (
        <span
          key={i}
          className={`w-[2.5px] rounded-full bg-current ${active ? "animate-bar" : ""}`}
          style={{ height: `${h * 100}%`, animationDelay: `${i * -0.23}s` }}
        />
      ))}
    </span>
  );
}
