"use client";

import { useEffect, useId, useRef } from "react";
import { OTPInput, type SlotProps } from "input-otp";
import { cn } from "@/lib/cn";

/**
 * A number PIN as a row of boxes, masked by default (a dot per digit), for the host password.
 *
 * Built on `input-otp` like CodeInput: ONE real <input type="password"> stretched invisibly over
 * the boxes, so typing, paste, backspace, arrow keys, autofill and password managers (it carries
 * `autocomplete="current-password"` and its form `name`) behave as in any password field, and the
 * label points at that input for screen readers and tests.
 *
 * Only digits are kept. `revealed` shows the digits instead of dots. Bump `shake` (a counter) to
 * shake the row once, after a wrong try; it is skipped under reduced motion.
 */
export function PinInput({
  label,
  length,
  value,
  onChange,
  onComplete,
  name,
  error,
  hint,
  revealed = false,
  labelAction,
  shake = 0,
  disabled,
  autoFocus,
  ref,
}: {
  label: React.ReactNode;
  length: number;
  value: string;
  onChange: (value: string) => void;
  /** Called with the full PIN once the last box is filled. */
  onComplete?: (value: string) => void;
  name?: string;
  error?: React.ReactNode;
  hint?: React.ReactNode;
  revealed?: boolean;
  /** Something at the right end of the label row (the show/hide toggle). */
  labelAction?: React.ReactNode;
  shake?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const invalid = Boolean(error);
  const note = error ?? hint;
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!shake || !row || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A damped side-to-side: big first swing, settling fast. Transform only, and a new shake
    // cancels the one in flight.
    const anim = row.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-9px)" },
        { transform: "translateX(7px)" },
        { transform: "translateX(-4px)" },
        { transform: "translateX(2px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 420, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
    return () => anim.cancel();
  }, [shake]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <label htmlFor={id} className="text-[0.9375rem] font-medium leading-tight text-ink">
          {label}
        </label>
        {labelAction}
      </div>
      <div ref={rowRef}>
        <OTPInput
          id={id}
          ref={ref}
          name={name}
          type="password"
          maxLength={length}
          value={value}
          // Cleaned here rather than with `pattern`, which would refuse a whole paste for one space.
          onChange={(v) => onChange(digits(v, length))}
          pasteTransformer={(text) => digits(text, length)}
          onComplete={onComplete}
          disabled={disabled}
          autoFocus={autoFocus}
          inputMode="numeric"
          autoComplete="current-password"
          enterKeyHint="go"
          aria-invalid={invalid || undefined}
          aria-describedby={note ? noteId : undefined}
          containerClassName="w-full has-[:disabled]:opacity-60"
          render={({ slots }) => (
            <div className="grid w-full gap-2 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}>
              {slots.map((slot, i) => (
                <Slot key={i} {...slot} invalid={invalid} revealed={revealed} />
              ))}
            </div>
          )}
        />
      </div>
      {note && (
        <p
          id={noteId}
          aria-live="polite"
          className={cn("text-[0.875rem] leading-snug", invalid ? "font-medium text-pink-deep" : "font-light text-ink/65")}
        >
          {note}
        </p>
      )}
    </div>
  );
}

function Slot({
  char,
  isActive,
  hasFakeCaret,
  invalid,
  revealed,
}: SlotProps & { invalid: boolean; revealed: boolean }) {
  return (
    <div
      className={cn(
        "relative grid h-14 min-w-0 place-items-center rounded-[14px] bg-white leading-none text-ink sm:h-16",
        "ring-1 ring-inset ring-line transition-[box-shadow,background-color] duration-150 ease-out",
        char && "bg-paper-dim ring-transparent",
        isActive && "bg-white ring-2 ring-blue",
        invalid && "ring-2 ring-pink-deep",
      )}
    >
      {char &&
        (revealed ? (
          // Keyed by the character, so a new one settles in rather than swapping.
          <span key={`d${char}`} className="animate-slot-in font-pixel text-[1.75rem] motion-reduce:animate-none">
            {char}
          </span>
        ) : (
          <span key="dot" aria-hidden className="size-3 animate-slot-in rounded-full bg-ink motion-reduce:animate-none" />
        ))}
      {hasFakeCaret && (
        <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="h-[42%] w-[2px] rounded-full bg-blue animate-caret motion-reduce:animate-none" />
        </span>
      )}
    </div>
  );
}

function digits(text: string, length: number): string {
  return text.replace(/\D/g, "").slice(0, length);
}
