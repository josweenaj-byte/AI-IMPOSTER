"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#1a4ff1", "#fb87d0", "#0a0a0a", "#fcabde", "#ebf0ff"];

/**
 * Fires one burst of brand-coloured confetti when `when` turns true, once per `key`.
 * canvas-confetti is loaded only then; `disableForReducedMotion` skips it for people who asked for
 * less motion. Its canvas is fixed, pointer-events: none and removed when the burst ends.
 */
export function useCelebrate(when: boolean, key: string) {
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (!when || fired.current === key) return;
    let cancelled = false;
    void import("canvas-confetti").then(({ default: confetti }) => {
      // Marked here, not before the import, so a StrictMode remount still gets its burst.
      if (cancelled || fired.current === key) return;
      fired.current = key;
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
