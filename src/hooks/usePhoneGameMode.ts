"use client";

import { useEffect } from "react";

/**
 * Phone behaviour for the time a player is in a game:
 *
 *  - Screen Wake Lock, so the phone doesn't dim and lock while you wait in the lobby or watch the
 *    big screen. The browser drops the lock whenever the page is hidden, so it is asked for again
 *    when the page comes back. Browsers without it (older iOS) just carry on.
 *  - No pull-to-refresh or scroll chaining on the page (Chrome on Android reloads on an overscroll
 *    at the top, easy to set off while tapping an answer).
 *  - The browser bar colour follows the screen: the blue ground outside the game, white inside.
 */
export function usePhoneGameMode(inGame: boolean) {
  useEffect(() => {
    if (!inGame || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone) void lock.release();
      } catch {
        // Denied (battery saver, an iframe without permission): the game still works.
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, [inGame]);

  useEffect(() => {
    if (!inGame) return;
    const root = document.documentElement;
    const before = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "none";
    return () => {
      root.style.overscrollBehaviorY = before;
    };
  }, [inGame]);

  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const before = meta.content;
    meta.content = inGame ? "#ffffff" : "#1a4ff1";
    return () => {
      if (meta) meta.content = before;
    };
  }, [inGame]);
}
