import { cn } from "@/lib/cn";

/**
 * A loading placeholder: a paper-dim block that breathes (opacity only, no shimmer gradient).
 * Size it with className. Reduced motion holds it still.
 */
export function Skeleton({
  className,
  ground = "light",
  ...rest
}: { ground?: "light" | "dark" } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        "rounded-tile motion-safe:animate-breathe",
        ground === "dark" ? "bg-white/10" : "bg-paper-dim",
        className,
      )}
      {...rest}
    />
  );
}
