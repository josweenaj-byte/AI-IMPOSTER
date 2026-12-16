"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Wraps a game screen and makes casual copying awkward.
 *
 * Be clear about what this is: deterrence. No web page can block an OS screenshot (the phone's
 * side buttons, Snipping Tool, a second phone's camera), and most screenshot shortcuts never reach
 * the browser at all. What we can do while this is mounted:
 *
 *  - prevent the default for contextmenu, selectstart, dragstart, copy and cut (editable fields
 *    are left alone so typing a name still works);
 *  - turn off text selection and the iOS long-press callout for the subtree (globals.css,
 *    [data-screen-guard]);
 *  - blur the content and show "Paused — come back to the game" whenever the page is hidden, the
 *    window loses focus, or a screenshot-ish key reaches us (PrintScreen, Cmd/Ctrl+Shift+3/4/5/S,
 *    or Cmd+Shift held, since macOS swallows the digit), or three fingers land on the screen (the
 *    screenshot gesture on many Android phones: Xiaomi, OnePlus, Oppo, Vivo, Realme, and Samsung's
 *    palm swipe begins as a multi-finger touch). The blur is applied instantly; it clears
 *    600 ms after focus returns (or, for a key, on the next tap/click once a short minimum has
 *    passed), so a screenshot taken during the switch catches the blur;
 *  - hide the subtree when printing (globals.css @media print);
 *  - optionally tile a faint watermark (the player's name) over everything, so a leak is traceable.
 */
const RESUME_DELAY_MS = 600;
const KEY_MIN_PAUSE_MS = 1500;

function isEditable(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"));
}

function isScreenshotKey(e: KeyboardEvent) {
  if (e.key === "PrintScreen" || e.code === "PrintScreen") return true;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || !e.shiftKey) return false;
  // macOS: Cmd+Shift+3/4/5 (the digit often never arrives, so Cmd+Shift alone counts).
  // Windows: Win+Shift+S arrives as Meta+Shift+S when it arrives at all.
  if (e.metaKey && (e.key === "Meta" || e.key === "Shift")) return true;
  return ["Digit3", "Digit4", "Digit5", "KeyS"].includes(e.code) || ["3", "4", "5", "s", "S", "#", "$", "%"].includes(e.key);
}

export function ScreenGuard({
  children,
  watermark,
  enabled = true,
  className,
}: {
  children: React.ReactNode;
  /** Faint tiled text over the guarded area, e.g. the player's name. */
  watermark?: string;
  enabled?: boolean;
  className?: string;
}) {
  const [paused, setPaused] = useState(false);
  const resumeTimer = useRef<number | undefined>(undefined);
  const notBefore = useRef(0);

  const pause = useCallback((minMs = 0) => {
    window.clearTimeout(resumeTimer.current);
    notBefore.current = Math.max(notBefore.current, Date.now() + minMs);
    setPaused(true);
  }, []);

  /**
   * Clear the pause after the grace period. Focus/visibility returns also require the document to
   * have focus by then; a tap or click is proof enough that someone is back, so it skips that check
   * (some kiosk/embedded windows never report focus).
   */
  const scheduleResume = useCallback((requireFocus = true) => {
    if (document.visibilityState === "hidden") return;
    window.clearTimeout(resumeTimer.current);
    const wait = Math.max(RESUME_DELAY_MS, notBefore.current - Date.now());
    resumeTimer.current = window.setTimeout(() => {
      if (document.visibilityState === "hidden") return;
      if (requireFocus && !document.hasFocus()) return;
      setPaused(false);
    }, wait);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const block = (e: Event) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? pause() : scheduleResume());
    const onBlur = () => pause();
    const onFocus = () => scheduleResume();
    const onKey = (e: KeyboardEvent) => {
      if (isScreenshotKey(e)) pause(KEY_MIN_PAUSE_MS);
    };
    // After a key-triggered pause the window may never lose focus, so the next deliberate
    // tap or click brings the game back.
    const onInteract = (e: Event) => {
      // Three or more fingers: likely a screenshot gesture, so blur first and hold it a moment.
      if (typeof TouchEvent !== "undefined" && e instanceof TouchEvent && e.touches.length >= 3) {
        pause(KEY_MIN_PAUSE_MS);
        return;
      }
      scheduleResume(false);
    };
    const onPageHide = () => pause();
    const onBeforePrint = () => pause();

    const opts = { capture: true } as const;
    const blocked = ["contextmenu", "selectstart", "dragstart", "copy", "cut"] as const;
    blocked.forEach((t) => document.addEventListener(t, block, opts));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("keydown", onKey, opts);
    window.addEventListener("keyup", onKey, opts); // Windows fires PrintScreen on keyup only.
    window.addEventListener("pointerdown", onInteract, opts);
    window.addEventListener("touchstart", onInteract, opts);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      blocked.forEach((t) => document.removeEventListener(t, block, opts));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("keydown", onKey, opts);
      window.removeEventListener("keyup", onKey, opts);
      window.removeEventListener("pointerdown", onInteract, opts);
      window.removeEventListener("touchstart", onInteract, opts);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("pagehide", onPageHide);
      window.clearTimeout(resumeTimer.current);
    };
  }, [enabled, pause, scheduleResume]);

  // Clicking the overlay counts as coming back (the pointerdown listener schedules the resume).
  const showPaused = enabled && paused;

  const markUrl = useMemo(() => (watermark ? watermarkTile(watermark) : null), [watermark]);

  return (
    <div
      data-screen-guard={enabled ? "" : undefined}
      data-paused={showPaused ? "" : undefined}
      className={cn("relative", className)}
    >
      <div
        inert={showPaused}
        aria-hidden={showPaused || undefined}
        className={cn(
          // Blur on instantly (no transition in), ease out when the game comes back.
          showPaused ? "opacity-40 blur-[28px]" : "transition-[filter,opacity] duration-300 ease-out",
        )}
      >
        {children}
      </div>

      {enabled && markUrl && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 opacity-[0.07]"
          style={{ backgroundImage: `url("${markUrl}")`, backgroundSize: "260px 150px" }}
        />
      )}

      {showPaused && (
        <div role="alert" className="fixed inset-0 z-50 grid place-items-center p-6">
          <div className="flex max-w-[20rem] flex-col items-center gap-4 rounded-panel bg-ink px-7 py-8 text-center text-white">
            <span aria-hidden className="grid size-12 place-items-center rounded-full bg-white/10">
              <EyeOff className="size-5" strokeWidth={2} />
            </span>
            <p className="text-[1.625rem] font-light leading-tight tracking-[-0.035em]">
              Paused — come back to the{" "}
              <span className="font-script text-[1.2em] font-normal tracking-normal text-pink">game</span>
            </p>
            <p className="text-[0.9375rem] font-light leading-snug text-white/70">Tap anywhere to carry on.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** An SVG tile with the text at -30°, as a data URI (no gradients, just text). */
function watermarkTile(text: string) {
  const safe = text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="150">` +
    `<text x="130" y="75" text-anchor="middle" dominant-baseline="middle" transform="rotate(-30 130 75)" ` +
    `font-family="system-ui, sans-serif" font-size="16" font-weight="600" fill="#0a0a0a">${safe}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
