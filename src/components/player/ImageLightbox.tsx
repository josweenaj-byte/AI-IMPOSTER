"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import { ProtectedImage } from "@/components/protect";
import { EASE_HOUSE, EASE_OUT } from "./motion";

/**
 * One picture, as big as the phone allows, on ink. Still a canvas (ProtectedImage), still
 * watermarked. Optionally carries the pick button so people can answer from the close-up.
 * Escape, the close button and a tap on the backdrop all close it.
 */
export function ImageLightbox({
  open,
  src,
  slot,
  watermark,
  onClose,
  onPick,
  pickLabel,
  canPick,
}: {
  open: boolean;
  src: string | null;
  slot: string | null;
  watermark?: string;
  onClose: () => void;
  onPick?: () => void;
  /** Button text while answers are open. */
  pickLabel?: string;
  canPick?: boolean;
}) {
  const reduce = useReducedMotion();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    barRef.current?.querySelector("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);

  // Rendered inside the ScreenGuard subtree on purpose (no portal): when the guard pauses, the
  // close-up blurs with everything else.
  return (
    <AnimatePresence>
      {open && src && slot && (
        <motion.div
          key="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Picture ${slot}, close-up`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
          className="fixed inset-0 z-[60] flex flex-col bg-ink text-white"
          onClick={onClose}
        >
          <div ref={barRef} className="flex items-center justify-between px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <span className="font-pixel text-[1.5rem] leading-none">{slot}</span>
            <IconButton label="Close" tone="light" onClick={onClose}>
              <X className="size-5" strokeWidth={2.2} />
            </IconButton>
          </div>
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.32, ease: EASE_HOUSE } }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
            className="relative min-h-0 flex-1 px-3"
          >
            <ProtectedImage
              src={src}
              alt={`Picture ${slot}`}
              watermark={watermark}
              fit="contain"
              ground="dark"
              className="size-full rounded-tile bg-transparent"
            />
          </motion.div>
          {onPick && (
            <div
              className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4"
              onClick={(e) => e.stopPropagation()}
            >
              <Button tone="light" size="lg" block disabled={!canPick} onClick={onPick}>
                {canPick ? (pickLabel ?? `${slot} is the AI`) : "Answers are locked"}
              </Button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
