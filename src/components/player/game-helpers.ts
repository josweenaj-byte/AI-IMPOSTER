"use client";

import { useCallback, useSyncExternalStore } from "react";
import { ANSWER_GRACE_MS } from "@/lib/game/rules";
import type { PublicStateRow, Slot } from "@/lib/game/types";

/** Round names in the BeachHack voice. Round 4 is the finale (finalists only, speed bonus). */
export const ROUND_LABEL: Record<number, { kicker: string; ask: string }> = {
  1: { kicker: "Round 1", ask: "AI or human" },
  2: { kicker: "Round 2", ask: "Pick the AI" },
  3: { kicker: "Round 3", ask: "Find the AI" },
  4: { kicker: "Finale", ask: "AI or human" },
};

export function roundLabel(round: number) {
  return ROUND_LABEL[round] ?? ROUND_LABEL[1];
}

/** "Question 3 of 6" for the running question (QUESTION counts it as the next one, REVEAL as done). */
export function questionNumber(state: PublicStateRow): { n: number; total: number } {
  const r = String(state.current_round);
  const total = state.progress?.totals?.[r] ?? 0;
  const done = state.progress?.completed?.[r] ?? 0;
  const n = state.phase === "QUESTION" ? done + 1 : Math.max(1, done);
  return { n: Math.min(n, Math.max(total, 1)), total: Math.max(total, n) };
}

/** How a choice reads to a person. */
export function choiceName(choice: Slot | string): string {
  if (choice === "AI") return "AI";
  if (choice === "HUMAN") return "Human";
  // A set of pictures marked AI: "" none, "AC" → "A and C", "ABD" → "A, B and D".
  if (choice === "") return "None";
  const l = choice.split("");
  return l.length === 1 ? l[0] : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** The two podium places: finalists only once anyone has qualified (a host can hand-pick finalists). */
export { podiumPool } from "@/lib/game/rules";

const QUARTER = 250;

/**
 * Quarter-seconds left until `endsAt` on the server clock (negative after the buzzer), re-rendering
 * four times a second while a question runs. Quantised so the snapshot is stable between ticks.
 */
export function useQuartersLeft(endsAt: Date | string | null, now: () => number): number | null {
  const end = endsAt ? new Date(endsAt).getTime() : null;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (end === null) return () => {};
      const id = window.setInterval(notify, QUARTER);
      return () => window.clearInterval(id);
    },
    [end],
  );
  const read = useCallback(() => (end === null ? null : Math.ceil((end - now()) / QUARTER)), [end, now]);
  return useSyncExternalStore(subscribe, read, () => null);
}

/** Whether this phone should still offer the answer buttons (the server keeps the 750 ms grace too). */
export function answersOpen(state: PublicStateRow, quartersLeft: number | null): boolean {
  if (state.phase !== "QUESTION" || state.timer_expired) return false;
  if (quartersLeft === null) return true;
  return quartersLeft * QUARTER > -ANSWER_GRACE_MS;
}
