"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * The player's token for one game. Stored in localStorage under `aiimp:<CODE>`; when the URL has
 * `?slot=N` (several test players in one browser) it uses sessionStorage `aiimp:<CODE>:<N>` instead.
 * `ready` is false during SSR/hydration, so don't decide "show join form" until it's true.
 */
const EVENT = "aiimp:session";

function slotFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const slot = new URLSearchParams(window.location.search).get("slot");
  return slot && /^[\w-]{1,16}$/.test(slot) ? slot : null;
}

function location(code: string): { storage: Storage; key: string } | null {
  if (typeof window === "undefined") return null;
  const upper = code.toUpperCase();
  const slot = slotFromUrl();
  try {
    return slot ? { storage: window.sessionStorage, key: `aiimp:${upper}:${slot}` } : { storage: window.localStorage, key: `aiimp:${upper}` };
  } catch {
    return null; // storage disabled (private mode on some browsers)
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(EVENT, listener);
  };
}

const noopSubscribe = () => () => {};

export function usePlayerSession(code: string): {
  token: string | null;
  setToken: (token: string) => void;
  clear: () => void;
  ready: boolean;
} {
  const read = useCallback(() => {
    const loc = location(code);
    try {
      return loc ? loc.storage.getItem(loc.key) : null;
    } catch {
      return null;
    }
  }, [code]);
  const token = useSyncExternalStore(subscribe, read, () => null);
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const setToken = useCallback(
    (value: string) => {
      const loc = location(code);
      try {
        loc?.storage.setItem(loc.key, value);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [code],
  );
  const clear = useCallback(() => {
    const loc = location(code);
    try {
      loc?.storage.removeItem(loc.key);
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  }, [code]);

  return useMemo(() => ({ token, setToken, clear, ready }), [token, setToken, clear, ready]);
}
