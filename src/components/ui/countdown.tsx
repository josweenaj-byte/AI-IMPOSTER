"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

/**
 * A ring that empties clockwise around the seconds left, in Geist Pixel Square.
 *
 * Feed it `remainingMs` from the server clock as often as you like (every frame, every 250 ms,
 * or only when the question starts): each new value re-anchors a local deadline, and the ring
 * runs smoothly in between on requestAnimationFrame, writing straight to the SVG (no React state
 * per frame). Seconds re-render once per second. Set `running={false}` to freeze it.
 *
 * Last 5 s (and at 0): ring and digits turn pink (pink-deep digits on light grounds, pink-soft on
 * blue, for contrast) and the digits give a small tick each second. Reduced motion: the ring steps once a second, no tick.
 */
const SIZES = { sm: 56, md: 96, lg: 160, xl: 240, stage: 340 } as const;
export type CountdownSize = keyof typeof SIZES;
const WARN_MS = 5000;

export function Countdown({
  remainingMs,
  totalMs,
  size = "md",
  ground = "light",
  running = true,
  className,
  label = "seconds left",
}: {
  remainingMs: number;
  totalMs: number;
  /** Preset or a pixel diameter. */
  size?: CountdownSize | number;
  /** What it sits on: light (white/dim), dark (ink), blue. */
  ground?: "light" | "dark" | "blue";
  running?: boolean;
  className?: string;
  /** Accessible suffix, read as "12 seconds left". */
  label?: string;
}) {
  const reduce = useReducedMotion();
  const px = typeof size === "number" ? size : SIZES[size];
  const stroke = Math.max(3, Math.round(px * 0.045));
  const r = (px - stroke) / 2;
  const c = 2 * Math.PI * r;

  const clampMs = (ms: number) => Math.max(0, Math.min(ms, totalMs));
  const [secs, setSecs] = useState(() => Math.ceil(clampMs(remainingMs) / 1000));
  const arcRef = useRef<SVGCircleElement>(null);
  const digitsRef = useRef<HTMLSpanElement>(null);

  // Anchor: deadline on the performance clock, re-set whenever the parent gives a new reading.
  useEffect(() => {
    const deadline = performance.now() + clampMs(remainingMs);
    let raf = 0;
    let lastSec = -1;

    const paint = () => {
      const left = running ? Math.max(0, deadline - performance.now()) : clampMs(remainingMs);
      const s = Math.ceil(left / 1000);
      // Reduced motion: the ring moves in whole seconds instead of gliding.
      const shownMs = reduce ? s * 1000 : left;
      const frac = totalMs > 0 ? Math.min(1, shownMs / totalMs) : 0;
      if (arcRef.current) arcRef.current.style.strokeDashoffset = String(c * (1 - frac));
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
  }, [remainingMs, totalMs, running, reduce, c]);

  // Stays pink at 0 too, so "time's up" reads as the end of the warning, not a reset.
  const warn = secs * 1000 <= WARN_MS;

  // The per-second tick in the last 5 s: a tiny scale-down settle, transform only (WAAPI).
  useEffect(() => {
    if (!warn || reduce || !running) return;
    const anim = digitsRef.current?.animate(
      [{ transform: "scale(1.08)" }, { transform: "scale(1)" }],
      { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
    return () => anim?.cancel();
  }, [secs, warn, reduce, running]);

  const trackClass = ground === "light" ? "stroke-line" : ground === "dark" ? "stroke-white/15" : "stroke-white/25";
  const arcClass = warn ? (ground === "blue" ? "stroke-pink-soft" : "stroke-pink") : ground === "blue" ? "stroke-white" : ground === "dark" ? "stroke-white" : "stroke-blue";
  // Pink that still reads on each ground: pink-deep on white (5.1:1), pink on ink, pink-soft on blue.
  const digitClass = warn
    ? ground === "light"
      ? "text-pink-deep"
      : ground === "blue"
        ? "text-pink-soft"
        : "text-pink"
    : ground === "light"
      ? "text-ink"
      : "text-white";

  return (
    <div
      role="timer"
      aria-label={`${secs} ${label}`}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: px, height: px }}
    >
      <svg aria-hidden width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="absolute inset-0 -rotate-90">
        <circle cx={px / 2} cy={px / 2} r={r} fill="none" strokeWidth={stroke} className={trackClass} />
        <circle
          ref={arcRef}
          cx={px / 2}
          cy={px / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, clampMs(remainingMs) / (totalMs || 1)))}
          className={cn(arcClass, "transition-[stroke] duration-300")}
        />
      </svg>
      <span
        ref={digitsRef}
        aria-hidden
        className={cn(
          "font-pixel font-medium leading-none tabular-nums transition-colors duration-300",
          digitClass,
        )}
        style={{ fontSize: Math.round(px * (secs >= 100 ? 0.3 : 0.4)) }}
      >
        {secs}
      </span>
    </div>
  );
}
