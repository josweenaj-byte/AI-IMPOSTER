"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Server-corrected clock. Timers must use this, never bare Date.now(): phones' clocks are often off
 * by seconds. One shared offset per page: three samples of GET /api/time, keeping the one with the
 * shortest round trip (offset = server time - midpoint of the request), re-synced every 5 minutes.
 */
type ClockState = { offsetMs: number; synced: boolean };

let clock: ClockState = { offsetMs: 0, synced: false };
const listeners = new Set<() => void>();
let syncing: Promise<void> | null = null;
let lastSync = 0;
const RESYNC_MS = 5 * 60_000;

async function sample(): Promise<{ offset: number; rtt: number } | null> {
  try {
    const t0 = Date.now();
    const res = await fetch("/api/time", { cache: "no-store" });
    const t1 = Date.now();
    if (!res.ok) return null;
    const { now } = (await res.json()) as { now: number };
    return { offset: now - (t0 + t1) / 2, rtt: t1 - t0 };
  } catch {
    return null;
  }
}

/** Exposed for tests and for code outside React. */
export function syncServerClock(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    let best: { offset: number; rtt: number } | null = null;
    for (let i = 0; i < 3; i++) {
      const s = await sample();
      if (s && (!best || s.rtt < best.rtt)) best = s;
    }
    lastSync = Date.now();
    if (best) {
      clock = { offsetMs: Math.round(best.offset), synced: true };
      listeners.forEach((l) => l());
    }
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

export function serverNow(): number {
  return Date.now() + clock.offsetMs;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!clock.synced || Date.now() - lastSync > RESYNC_MS) void syncServerClock();
  const timer = setInterval(() => void syncServerClock(), RESYNC_MS);
  return () => {
    listeners.delete(listener);
    clearInterval(timer);
  };
}

const getSnapshot = () => clock;
const serverSnapshot: ClockState = { offsetMs: 0, synced: false };

/** @returns now(): server-corrected epoch ms; offsetMs; synced (false until the first sample lands). */
export function useServerClock(): { now: () => number; offsetMs: number; synced: boolean } {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
  const now = useCallback(() => serverNow(), []);
  return { now, offsetMs: state.offsetMs, synced: state.synced };
}

/** Test helper: forget the shared offset. */
export function __resetServerClock(): void {
  clock = { offsetMs: 0, synced: false };
  lastSync = 0;
  syncing = null;
}
