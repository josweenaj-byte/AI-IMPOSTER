"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * Label above, input, then hint or error below. The input is 16px+ so iOS doesn't zoom on focus,
 * at least 48px tall, white with a hairline, and gets a 2px blue ring on focus (pink-deep when
 * there's an error). Error text is wired with aria-invalid + aria-describedby.
 *
 * `pixel` sets the value in Geist Pixel Square, uppercase and spaced (game codes).
 * `size` md 48px | lg 64px (the big code box on the join screen).
 */
export type FieldProps = {
  label: React.ReactNode;
  error?: React.ReactNode;
  hint?: React.ReactNode;
  pixel?: boolean;
  size?: "md" | "lg";
  /** Hide the label visually (still read by screen readers). */
  hideLabel?: boolean;
  /** An icon at the left edge inside the input (decorative). */
  leading?: React.ReactNode;
  /** Something at the right edge inside the input (a counter, a button). */
  trailing?: React.ReactNode;
  className?: string;
  inputClassName?: string;
  ref?: React.Ref<HTMLInputElement>;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "size" | "className">;

export function Field({
  label,
  error,
  hint,
  pixel = false,
  size = "md",
  hideLabel = false,
  leading,
  trailing,
  className,
  inputClassName,
  id: idProp,
  ref,
  ...rest
}: FieldProps) {
  const auto = useId();
  const id = idProp ?? auto;
  const noteId = `${id}-note`;
  const invalid = Boolean(error);
  const note = error ?? hint;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className={cn("text-[0.9375rem] font-medium leading-tight text-ink", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        {leading && (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink/45",
              invalid && "text-pink-deep",
            )}
          >
            {leading}
          </span>
        )}
        <input
          ref={ref}
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={note ? noteId : undefined}
          className={cn(
            "block w-full min-w-0 rounded-[1rem] bg-white text-ink ring-1 ring-inset ring-line",
            "placeholder:text-ink/35 transition-shadow duration-150 ease-out",
            "outline-none focus:ring-2 focus:ring-blue",
            "disabled:bg-paper-dim disabled:text-ink/60",
            invalid && "ring-2 ring-pink-deep focus:ring-pink-deep",
            size === "lg" ? "h-16 px-5 text-[1.375rem]" : "h-12 px-4 text-[1rem]",
            pixel && "font-pixel uppercase tracking-[0.18em] placeholder:tracking-[0.18em]",
            pixel && size === "lg" && "text-[1.75rem]",
            trailing ? "pr-14" : "",
            leading && "pl-11",
            inputClassName,
          )}
          {...rest}
        />
        {trailing && <div className="absolute inset-y-0 right-2 flex items-center">{trailing}</div>}
      </div>
      {note && (
        <p
          id={noteId}
          className={cn("text-[0.875rem] leading-snug", invalid ? "font-medium text-pink-deep" : "font-light text-ink/65")}
        >
          {note}
        </p>
      )}
    </div>
  );
}
