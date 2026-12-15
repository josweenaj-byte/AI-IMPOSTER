"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { serverNow } from "@/hooks/useServerClock";
import { cn } from "@/lib/cn";
import type { PublicStateRow } from "@/lib/game/types";

gsap.registerPlugin(useGSAP);
// Scenes animate optional parts (slot letters, stamps) by selector; a missing one is expected.
gsap.config({ nullTargetWarn: false });

export { gsap, useGSAP };

/**
 * Shared pieces of the projector stage.
 *
 * Everything on the stage is laid out on one fixed 1920×1080 canvas in CSS pixels and scaled as a
 * whole to fit the screen (letterboxed, never cropped, never scrolling). So sizes below are plain
 * px, not vw clamps: a 1280×720 projector shows exactly the same picture at 2/3 scale.
 */
export const STAGE_W = 1920;
export const STAGE_H = 1080;

/** Expo out: the house arrival curve. Quint out for quicker UI bits. Ease-in-out for on-screen moves. */
export const EXPO = "expo.out";
export const EASE_HOUSE: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_MOVE: [number, number, number, number] = [0.77, 0, 0.175, 1];

export type StageGround = "light" | "ink";

/**
 * Scales the 1920×1080 canvas to the largest size that fits the window. The scale is written
 * straight to the element (no React state per resize); the canvas stays invisible until the first
 * measurement so the server HTML never flashes at the wrong size.
 */
export function StageCanvas({ ground, children }: { ground: StageGround; children: React.ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const fit = () => {
      const s = Math.min(frame.clientWidth / STAGE_W, frame.clientHeight / STAGE_H);
      canvas.style.transform = `translate(-50%, -50%) scale(${s})`;
      canvas.style.opacity = "1";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(frame);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={frameRef}
      className={cn(
        // The letterbox bars take the scene's ground, so 16:10 and 4:3 screens look intentional.
        "fixed inset-0 overflow-hidden transition-[background-color] duration-700 ease-out",
        ground === "ink" ? "bg-ink" : "bg-ground",
      )}
    >
      <div
        ref={canvasRef}
        data-stage-canvas=""
        className="absolute left-1/2 top-1/2 origin-center overflow-hidden opacity-0"
        style={{ width: STAGE_W, height: STAGE_H }}
      >
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// A shared, server-corrected "now" that ticks a few times a second, for countdown readings.
// The server snapshot is 0 so hydration matches; callers treat 0 as "not known yet".
// ------------------------------------------------------------------------------------------------

let nowValue = 0;
const nowListeners = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | undefined;

function subscribeNow(listener: () => void) {
  nowListeners.add(listener);
  if (!nowTimer) {
    nowValue = serverNow();
    nowTimer = setInterval(() => {
      nowValue = serverNow();
      nowListeners.forEach((l) => l());
    }, 250);
  }
  return () => {
    nowListeners.delete(listener);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = undefined;
    }
  };
}

export function useStageNow(): number {
  return useSyncExternalStore(
    subscribeNow,
    () => nowValue,
    () => 0,
  );
}

// ------------------------------------------------------------------------------------------------
// Game-derived labels
// ------------------------------------------------------------------------------------------------

export const ROUND_NAME: Record<number, string> = {
  1: "AI or human",
  2: "Pick the AI of two",
  3: "Pick the AI of four",
  4: "The finale",
};

/** "Question n of total" for the running round. During a reveal the question already counts as done. */
export function questionNumber(state: PublicStateRow): { n: number; total: number } {
  const r = String(state.current_round);
  const total = state.progress?.totals?.[r] ?? 0;
  const done = state.progress?.completed?.[r] ?? 0;
  const n = state.phase === "QUESTION" ? done + 1 : done;
  return { n: Math.max(1, Math.min(n, Math.max(total, 1))), total: Math.max(total, n) };
}

/** The pixel kicker with the S08 pink square, sized for the stage. */
export function StageEyebrow({
  children,
  tone = "light",
  className,
}: {
  children: React.ReactNode;
  tone?: StageGround;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-3 font-pixel text-[22px] uppercase leading-none tracking-[0.04em]",
        tone === "ink" ? "text-white" : "text-ink",
        className,
      )}
    >
      <span aria-hidden className="size-[0.5em] shrink-0 bg-pink" />
      {children}
    </p>
  );
}

/**
 * Counts a number up from 0 once, on mount (vote counts at the reveal). Renders the final value on
 * the server and for reduced motion. Writes the text node directly, no React state per frame.
 */
export function CountUpOnce({
  value,
  delay = 0,
  duration = 0.9,
  reduce,
  className,
  style,
}: {
  value: number;
  delay?: number;
  duration?: number;
  reduce: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current?.firstChild;
    if (reduce || value === 0 || !(node instanceof Text)) return;
    const obj = { v: 0 };
    node.nodeValue = "0";
    const tween = gsap.to(obj, {
      v: value,
      delay,
      duration,
      ease: EXPO,
      onUpdate: () => {
        node.nodeValue = String(Math.round(obj.v));
      },
    });
    return () => {
      tween.kill();
      node.nodeValue = String(value);
    };
  }, [value, delay, duration, reduce]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)} style={style}>
      {value}
    </span>
  );
}
