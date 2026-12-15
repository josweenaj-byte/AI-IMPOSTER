"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminAction, type AdminAction, type ExpectedState } from "@/lib/client/api";
import type { Phase } from "@/lib/game/types";
import { useAction } from "./use-action";

/** The state a move was aimed at: the server refuses it (409 STALE_STATE) if the game has left it. */
export type Expect = ExpectedState;

/** How long a control stays held after its move succeeded if the live row never shows the change. */
export const HOLD_MS = 4_000;

/**
 * Phase-sensitive admin moves (reveal, next, start round…) for the live console. Each one carries
 * the phase and question the host was looking at, so a press that lands just after auto-run (or
 * the host's own previous press) moved the game on is refused instead of hitting the next
 * question. After a move succeeds its control stays held until the live row shows a different
 * phase or question (or HOLD_MS passes), so a double press can't fire twice.
 */
export function useLiveAction(gameId: string, row: { phase: Phase; active_question_id: string | null }) {
  const { run, pending, busy } = useAction();
  const [holds, setHolds] = useState<ReadonlyMap<string, Expect>>(() => new Map());
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const id of t.values()) window.clearTimeout(id);
    };
  }, []);

  const phase = row.phase;
  const questionId = row.active_question_id;

  /** The state the host is looking at right now. */
  const snapshot = useCallback((): Expect => ({ phase, questionId }), [phase, questionId]);

  const release = useCallback((key: string) => {
    window.clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    setHolds((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const act = useCallback(
    async (key: string, action: AdminAction, opts: { success?: string; expect?: Expect } = {}) => {
      const expect = opts.expect ?? { phase, questionId };
      const res = await run(key, () => adminAction(gameId, action, { expect }), { success: opts.success });
      if (res !== undefined) {
        window.clearTimeout(timers.current.get(key));
        timers.current.set(key, window.setTimeout(() => release(key), HOLD_MS));
        setHolds((prev) => new Map(prev).set(key, expect));
      }
      return res;
    },
    [gameId, phase, questionId, run, release],
  );

  /** True while `key`'s last successful move hasn't shown up in the live row yet. */
  const held = useCallback(
    (key: string) => {
      const h = holds.get(key);
      return h !== undefined && h.phase === phase && h.questionId === questionId;
    },
    [holds, phase, questionId],
  );

  return { act, run, pending, busy, held, snapshot };
}
