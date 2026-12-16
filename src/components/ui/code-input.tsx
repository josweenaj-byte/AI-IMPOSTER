"use client";

import { useId } from "react";
import { OTPInput, type SlotProps } from "input-otp";
import { cn } from "@/lib/cn";

/**
 * The game code as a row of boxes, one character each.
 *
 * Built on `input-otp`: ONE real <input> stretched invisibly over the boxes, which only draw its
 * value. That is what keeps typing reliable everywhere: no focus hopping between six inputs, so
 * Android keyboards (Gboard sends keyCode 229 and composes text), iOS autocorrect and dictation,
 * paste (long-press on iOS too), backspace, arrow keys, selection and password managers all behave
 * as they do in any text field. It also submits with its form (`name`) and works before hydration.
 *
 * Letters are uppercased, anything that isn't A-Z or 0-9 is dropped, and a pasted link or a code
 * with spaces/dashes ("ABC-123", "…/?code=abc123") is cleaned to just the code.
 */
export function CodeInput({
  label,
  length = 6,
  value,
  onChange,
  name,
  error,
  hint,
  placeholder,
  disabled,
  autoFocus,
  ref,
}: {
  label: React.ReactNode;
  length?: number;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  error?: React.ReactNode;
  hint?: React.ReactNode;
  /** Shown faintly in empty boxes, one character per box. */
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const invalid = Boolean(error);
  const note = error ?? hint;

  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={id} className="text-[0.9375rem] font-medium leading-tight text-ink">
        {label}
      </label>
      <OTPInput
        id={id}
        ref={ref}
        name={name}
        maxLength={length}
        value={value}
        // No `pattern`: the library would refuse a whole insert for one stray character (dictation,
        // autocorrect or a keyboard suggestion sending "ab-c12" at once). Everything is accepted and
        // cleaned here instead, so nothing a keyboard sends is ever lost.
        onChange={(v) => onChange(clean(v, length))}
        pasteTransformer={(text) => fromPaste(text, length)}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        // A game code, not an SMS one: no "From Messages" suggestion, no autocorrect, caps keyboard.
        inputMode="text"
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        // No password manager here, so the boxes keep their full width.
        pushPasswordManagerStrategy="none"
        aria-invalid={invalid || undefined}
        aria-describedby={note ? noteId : undefined}
        containerClassName="w-full has-[:disabled]:opacity-60"
        render={({ slots }) => (
          <div className="grid w-full gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}>
            {slots.map((slot, i) => (
              <Slot key={i} {...slot} invalid={invalid} />
            ))}
          </div>
        )}
      />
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

function Slot({ char, placeholderChar, isActive, hasFakeCaret, invalid }: SlotProps & { invalid: boolean }) {
  return (
    <div
      className={cn(
        "relative grid aspect-[5/6] min-w-0 place-items-center rounded-[14px] bg-white font-pixel leading-none text-ink",
        "text-[clamp(1.25rem,6.4vw,1.875rem)] ring-1 ring-inset ring-line",
        "transition-[box-shadow,background-color] duration-150 ease-out",
        char && "bg-paper-dim ring-transparent",
        isActive && "bg-white ring-2 ring-blue",
        invalid && "ring-2 ring-pink-deep",
        invalid && isActive && "ring-pink-deep",
      )}
    >
      {char ? (
        // Keyed by the character, so a new one settles in rather than swapping.
        <span key={char} className="animate-slot-in motion-reduce:animate-none">
          {char}
        </span>
      ) : placeholderChar && !isActive ? (
        <span className="text-ink/25">{placeholderChar}</span>
      ) : null}
      {hasFakeCaret && (
        <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="h-[42%] w-[2px] rounded-full bg-blue animate-caret motion-reduce:animate-none" />
        </span>
      )}
    </div>
  );
}

function clean(text: string, length: number): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, length);
}

/** A pasted code, or a pasted join link (`?code=…` or `/play/…`), down to just the code. */
function fromPaste(text: string, length: number): string {
  const link = text.match(/[?&]code=([A-Za-z0-9]+)/) ?? text.match(/\/play\/([A-Za-z0-9]+)/);
  return clean(link ? link[1] : text, length);
}
