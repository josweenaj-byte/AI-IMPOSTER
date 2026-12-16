"use client";

import { useLayoutEffect, useRef } from "react";
import { animate, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

/**
 * Numbers, codes and timers in Geist Pixel Square, tabular so digits don't jitter as they change.
 *
 * `countUp` tweens from the previous value to the new one (scores, vote counts). The first render
 * and the server render always show the final value; reduced motion jumps straight to it.
 */
export type PixelSize = "sm" | "md" | "lg" | "xl" | "stage";

const SIZE: Record<PixelSize, string> = {
  sm: "text-[1rem]",
  md: "text-[clamp(1.5rem,3vw,2rem)]",
  lg: "text-[clamp(2.25rem,4vw,3.5rem)]",
  xl: "text-[clamp(3rem,8vw,6rem)]",
  stage: "text-[clamp(5rem,16vw,14rem)]",
};

export function PixelNumber({
  value,
  pad,
  size = "md",
  countUp = false,
  format,
  className,
  ...rest
}: {
  value: number | string;
  /** Left-pad with zeros to this many digits ("07", "−07"). Numbers only. */
  pad?: number;
  size?: PixelSize;
  /** Tween numeric changes (600 ms, expo out). */
  countUp?: boolean;
  /** Custom formatter for numeric values, e.g. (n) => n.toLocaleString("en-IN"). */
  format?: (n: number) => string;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLSpanElement>, "children">) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  /** The number currently on screen, so an interrupted tween continues from where it is. */
  const shown = useRef<number | null>(null);

  // Negatives get a true minus sign ("−40"), outside the zero padding ("−07", not "0-7").
  const fmt = (n: number) => {
    if (format) return format(n);
    const r = Math.round(n);
    const digits = String(Math.abs(r));
    return `${r < 0 ? "\u2212" : ""}${pad ? digits.padStart(pad, "0") : digits}`;
  };
  const text = typeof value === "number" ? fmt(value) : value;

  // Layout effect so the old value is back on screen before the first paint of the new one.
  // We write the text node's nodeValue (the same node React owns) rather than textContent, which
  // would swap the node out from under React.
  useLayoutEffect(() => {
    if (typeof value !== "number") return;
    const from = shown.current;
    shown.current = value;
    const node = ref.current?.firstChild;
    if (!countUp || reduce || from === null || from === value || !(node instanceof Text)) return;
    node.nodeValue = fmt(from);
    const controls = animate(from, value, {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        shown.current = v;
        node.nodeValue = fmt(v);
      },
      onComplete: () => {
        shown.current = value;
        node.nodeValue = fmt(value);
      },
    });
    return () => {
      controls.stop();
      node.nodeValue = fmt(value);
    };
    // fmt is derived from pad/format; re-running on value change is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, countUp, reduce]);

  return (
    <span
      ref={ref}
      className={cn("font-pixel font-medium leading-[0.9] tracking-normal tabular-nums", SIZE[size], className)}
      {...rest}
    >
      {text}
    </span>
  );
}
