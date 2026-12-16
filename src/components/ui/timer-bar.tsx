"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

const WARN_MS = 5000;

/**
 * The phone's question clock: the seconds left in big pixel digits beside whatever you put on the
 * left (the round, the question number), and a full-width bar under it that drains to the left.
 *
 * Same contract as Countdown: feed `remainingMs` from the server clock as often as you like; each
 * value re-anchors a local deadline and the bar glides on requestAnimationFrame in between, writing
 * its transform directly (no React state per frame). The digits re-render once a second.
 *
 * Last 5 s and at 0: the bar and digits turn pink (pink-deep digits, 5.1:1 on white) and the
 * digits tick once a second. Reduced motion: the bar steps once a second, no tick.
 */
export function TimerBar({
  remainingMs,
  totalMs,
  running = true,
  children,
  className,
}: {
  remainingMs: number;
  totalMs: number;
  running?: boolean;
  /** The left side of the row (the round and question number). */
  children?: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const clampMs = (ms: number) => Math.max(0, Math.min(ms, totalMs));
  const [secs, setSecs] = useState(() => Math.ceil(clampMs(remainingMs) / 1000));
  const fillRef = useRef<HTMLSpanElement>(null);
  const digitsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const deadline = performance.now() + clampMs(remainingMs);
    let raf = 0;
    let lastSec = -1;
    const paint = () => {
      const left = running ? Math.max(0, deadline - performance.now()) : clampMs(remainingMs);
      const s = Math.ceil(left / 1000);
      const shown = reduce ? s * 1000 : left;
      const frac = totalMs > 0 ? Math.min(1, shown / totalMs) : 0;
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${frac})`;
      if (s !== lastSec) {
        lastSec = s;
        setSecs(s);
      }
      if (running && left > 0) raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
    // clampMs only depends on totalMs, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs, totalMs, running, reduce]);

  const warn = secs * 1000 <= WARN_MS;

  useEffect(() => {
    if (!warn || reduce || !running) return;
    const anim = digitsRef.current?.animate([{ transform: "scale(1.12)" }, { transform: "scale(1)" }], {
      duration: 320,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
    return () => anim?.cancel();
  }, [secs, warn, reduce, running]);

  return (
    <div role="timer" aria-label={`${secs} seconds left`} className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">{children}</div>
        <span aria-hidden className="flex shrink-0 items-baseline gap-1">
          <span
            ref={digitsRef}
            className={cn(
              "inline-block origin-bottom-right font-pixel text-[2.75rem] font-medium leading-[0.8] tabular-nums transition-colors duration-300",
              warn ? "text-pink-deep" : "text-ink",
            )}
          >
            {secs}
          </span>
          <span className={cn("text-[0.75rem] font-medium uppercase tracking-[0.12em]", warn ? "text-pink-deep" : "text-ink/55")}>sec</span>
        </span>
      </div>
      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-paper-dim ring-1 ring-inset ring-line">
        <span
          ref={fillRef}
          className={cn("block h-full w-full origin-left rounded-full transition-colors duration-300", warn ? "bg-pink" : "bg-blue")}
          style={{ transform: `scaleX(${totalMs > 0 ? clampMs(remainingMs) / totalMs : 0})` }}
        />
      </span>
    </div>
  );
}
