import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge only knows Tailwind's default scale, so it is told about the project's own
 * tokens here. Without this, `text-display` would be treated as a colour and wiped by `text-ink`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: ["ground", "ink", "ink-soft", "line", "blue", "blue-deep", "blue-50", "pink", "pink-deep", "pink-50", "pink-soft", "paper-dim"],
      font: ["sans", "pixel", "script"],
      radius: ["tile", "panel", "stage"],
      ease: ["house", "out", "in-out"],
    },
  },
});

/** Join class names, letting later Tailwind classes win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
