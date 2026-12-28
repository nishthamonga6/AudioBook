import { Wave } from "./Wave";

/** compact: only the sign on narrow phones, where the menu needs the room. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight">
      <Wave active={false} className="h-4 text-butter" />
      <span className={compact ? "max-[430px]:sr-only" : ""}>VoxBook</span>
    </span>
  );
}
