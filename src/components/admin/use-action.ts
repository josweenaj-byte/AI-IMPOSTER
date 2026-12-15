"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/client/api";

/** The message to show a person for any thrown value: the server's own sentence when there is one. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong. Try again.";
}

/** Shown when the server refused a move because the game had already moved on (409 STALE_STATE). */
export const STALE_MESSAGE = "The game moved on. Check the screen and try again.";

export function isStale(err: unknown): boolean {
  return err instanceof ApiError && err.code === "STALE_STATE";
}

/**
 * Runs admin actions with feedback: one key can't run twice at once (double clicks and key
 * repeats are dropped), `pending(key)` drives the button's spinner, `busy` is true while anything
 * runs, failures toast the server's message, and an optional success toast confirms. A move the
 * server refused as stale (the game moved on first) gets a calm note instead, and is not retried.
 */
export function useAction() {
  const running = useRef(new Set<string>());
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set());

  const run = useCallback(
    async <T>(key: string, fn: () => Promise<T>, opts: { success?: string; error?: string } = {}): Promise<T | undefined> => {
      if (running.current.has(key)) return undefined;
      running.current.add(key);
      setPendingKeys(new Set(running.current));
      try {
        const result = await fn();
        if (opts.success) toast.success(opts.success);
        return result;
      } catch (err) {
        if (isStale(err)) {
          toast(STALE_MESSAGE, { id: "stale-state" });
          return undefined;
        }
        toast.error(opts.error ?? errorMessage(err), opts.error ? { description: errorMessage(err) } : undefined);
        return undefined;
      } finally {
        running.current.delete(key);
        setPendingKeys(new Set(running.current));
      }
    },
    [],
  );

  const pending = useCallback((key: string) => pendingKeys.has(key), [pendingKeys]);
  return { run, pending, busy: pendingKeys.size > 0 };
}
