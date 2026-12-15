"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { ToolButton } from "./controls";

/**
 * A confirm step for anything that loses data (delete, reset, kick, re-run). Native <dialog> with
 * showModal(): real modal focus trap, Escape closes, the page behind is inert. The panel enters
 * with a short scale+fade from 0.96 (centre origin, it is a modal) and leaves faster than it came.
 *
 * `onConfirm` may be async: the confirm button spins, the dialog closes on success and stays open
 * on failure (the caller toasts the error and returns false / throws).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = "danger",
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel: string;
  /** danger = pink confirm (data is lost); blue = a reversible but deliberate step. */
  tone?: "danger" | "blue";
  /** Return false to keep the dialog open. */
  onConfirm: () => unknown | Promise<unknown>;
  /** Extra content between the text and the buttons (a "keep players" switch, say). */
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      const ok = await onConfirm();
      if (ok !== false) onOpenChange(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={() => onOpenChange(false)}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside the panel) closes.
        if (e.target === e.currentTarget && !pending) onOpenChange(false);
      }}
      aria-labelledby={titleId}
      className={cn(
        "m-auto w-[min(28rem,calc(100vw-2rem))] max-w-none rounded-panel bg-white p-0 text-ink",
        "backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]",
        // Enter 200 ms expo-ish ease-out; exit 140 ms. transform + opacity only.
        "opacity-100 [transform:scale(1)] transition-[opacity,transform,overlay,display] transition-discrete duration-[140ms] ease-out",
        "open:duration-200 starting:open:opacity-0 starting:open:[transform:scale(0.96)]",
        "[&:not([open])]:opacity-0 [&:not([open])]:[transform:scale(0.97)]",
        "motion-reduce:[transform:none] motion-reduce:starting:open:[transform:none]",
      )}
    >
      <div className="flex flex-col gap-5 p-6 sm:p-7">
          <div>
            <h2 id={titleId} className="text-[1.375rem] font-light leading-tight tracking-[-0.03em]">
              {title}
            </h2>
            {description && <div className="mt-2 text-[0.9375rem] font-light leading-relaxed text-ink/70">{description}</div>}
          </div>
          {children}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <ToolButton tone="quiet" onClick={() => onOpenChange(false)} disabled={pending} autoFocus>
              Cancel
            </ToolButton>
            <ToolButton tone={tone === "danger" ? "danger-solid" : "blue"} pending={pending} onClick={confirm}>
              {confirmLabel}
            </ToolButton>
          </div>
        </div>
    </dialog>
  );
}
