"use client";

import { useEffect } from "react";

const COLORS = ["#1a4ff1", "#fb87d0", "#0a0a0a", "#fcabde", "#ebf0ff"];
const STORE = "ai-imposter:celebrated";

/**
 * Celebrations that already fired, for the whole page and (best effort) the tab's session. Kept
 * outside the components so a remount (a screen re-keyed, StrictMode, a reconnect, even a reload)
 * never fires the same one twice.
 */
const fired = new Set<string>();

function hasFired(key: string): boolean {
  if (fired.has(key)) return true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "[]") as unknown;
    if (Array.isArray(saved) && saved.includes(key)) {
      fired.add(key);
      return true;
    }
  } catch {
    // storage blocked: the in-memory set still covers remounts
  }
  return false;
}

function markFired(key: string) {
  fired.add(key);
  try {
    // The last 40 are plenty for one game night.
    sessionStorage.setItem(STORE, JSON.stringify([...fired].slice(-40)));
  } catch {
    // ignore
  }
}

/**
 * Fires one burst of brand-coloured confetti when `when` turns true, once per `key`.
 * canvas-confetti is loaded only then; `disableForReducedMotion` skips it for people who asked for
 * less motion. Its canvas is fixed, pointer-events: none and removed when the burst ends.
 */
export function useCelebrate(when: boolean, key: string) {
  useEffect(() => {
    if (!when || hasFired(key)) return;
    let cancelled = false;
    void import("canvas-confetti").then(({ default: confetti }) => {
      // Marked here, not before the import, so a StrictMode remount still gets its burst.
      if (cancelled || hasFired(key)) return;
      markFired(key);
      const base = { colors: COLORS, disableForReducedMotion: true, ticks: 220, scalar: 0.9, zIndex: 55 };
      void confetti({ ...base, particleCount: 70, spread: 70, startVelocity: 42, origin: { x: 0.5, y: 0.62 } });
      window.setTimeout(() => {
        if (cancelled) return;
        void confetti({ ...base, particleCount: 40, angle: 60, spread: 55, origin: { x: 0, y: 0.7 } });
        void confetti({ ...base, particleCount: 40, angle: 120, spread: 55, origin: { x: 1, y: 0.7 } });
      }, 220);
    });
    return () => {
      cancelled = true;
    };
  }, [when, key]);
}

/**
 * A short double buzz when `when` turns true, once per `key` (e.g. a right answer, keyed on the
 * question id). Phones without the Vibration API (iOS Safari) simply get none.
 */
export function useHaptic(when: boolean, key: string, pattern: number | number[] = [16, 60, 22]) {
  useEffect(() => {
    if (!when || hasFired(key)) return;
    markFired(key);
    navigator.vibrate?.(pattern);
    // pattern is a constant at every call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when, key]);
}
