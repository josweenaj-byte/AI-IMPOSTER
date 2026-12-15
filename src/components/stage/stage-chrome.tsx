"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type { LiveStatus } from "@/hooks/useGameLive";
import { cn } from "@/lib/cn";
import type { StageGround } from "./stage-kit";

const IDLE_MS = 2500;

/**
 * Connection status, bottom-right of the canvas. "Live" is a faint dot and a word nobody in the
 * hall needs to read; anything else shows the kit's quiet "reconnecting" chip.
 */
function Status({ status, ground }: { status: LiveStatus; ground: StageGround }) {
  const live = status === "live";
  return (
    <div className="pointer-events-none absolute bottom-6 right-8 z-20" data-stage-status={status}>
      {live ? (
        <span
          className={cn(
            "inline-flex items-center gap-2 text-[15px] font-medium uppercase tracking-[0.14em]",
            ground === "ink" ? "text-white/60" : "text-ink/60",
          )}
        >
          <span aria-hidden className="relative grid size-2 place-items-center">
            <span className="absolute inset-0 rounded-full bg-pink motion-safe:animate-live" />
            <span className="relative size-2 rounded-full bg-pink" />
          </span>
          Live
        </span>
      ) : (
        <Chip tone={status === "error" ? "offline" : "reconnecting"} announce className="h-9 px-4 text-[16px] [&_svg]:size-4">
          {status === "connecting" ? "Connecting" : status === "error" ? "Offline, retrying" : "Reconnecting"}
        </Chip>
      )}
    </div>
  );
}

const subscribeFullscreen = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

/**
 * Fullscreen toggle in the window's top-right corner (outside the scaled canvas, so it stays a
 * normal-size control). It and the cursor hide after 2.5 s without mouse movement so nothing sits
 * on the projector; any movement brings them back. "F" toggles fullscreen too.
 */
function Fullscreen() {
  const isFull = useSyncExternalStore(
    subscribeFullscreen,
    () => Boolean(document.fullscreenElement),
    () => false,
  );
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const wake = () => {
      setIdle(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setIdle(true), IDLE_MS);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.metaKey || e.ctrlKey || e.altKey) return;
      void toggle();
    };
    timer.current = setTimeout(() => setIdle(true), IDLE_MS);
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Hide the cursor with the button, so it never sits in the middle of a question.
  useEffect(() => {
    document.documentElement.style.cursor = idle ? "none" : "";
    return () => {
      document.documentElement.style.cursor = "";
    };
  }, [idle]);

  return (
    <div
      className={cn(
        "fixed right-5 top-5 z-50 transition-[opacity,translate] duration-300 ease-out",
        idle ? "pointer-events-none -translate-y-1 opacity-0" : "opacity-100",
      )}
    >
      <IconButton
        label={isFull ? "Exit full screen (F)" : "Full screen (F)"}
        tone="quiet"
        onClick={() => void toggle()}
        className="shadow-none ring-1 ring-inset ring-line"
      >
        {isFull ? <Minimize2 className="size-[18px]" strokeWidth={2} /> : <Maximize2 className="size-[18px]" strokeWidth={2} />}
      </IconButton>
    </div>
  );
}

async function toggle() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Fullscreen can be refused (iframe, browser policy); the stage still works windowed.
  }
}

export const StageChrome = { Status, Fullscreen };
