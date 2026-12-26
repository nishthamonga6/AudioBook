import { Wave } from "./Wave";

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight">
      <Wave active={false} className="h-4 text-butter" />
      VoxBook
    </span>
  );
}
