"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Small admin controls in the kit's language (pills, hairlines, ink/blue, pink only for
 * destructive), sized for a dense console: the kit's Button stays for page-level calls to action.
 * Press feedback is a 0.97 scale on transform only; reduced motion keeps it still.
 */

export type ToolTone = "blue" | "ink" | "quiet" | "outline" | "danger" | "danger-solid";
export type ToolSize = "sm" | "md" | "lg";

const TOOL_TONE: Record<ToolTone, string> = {
  blue: "bg-blue text-white focus-visible:outline-blue",
  ink: "bg-ink text-white focus-visible:outline-ink",
  quiet: "bg-paper-dim text-ink hover:bg-line/70",
  outline: "bg-white text-ink ring-1 ring-inset ring-line hover:ring-ink/30",
  danger: "bg-white text-pink-deep ring-1 ring-inset ring-line hover:ring-pink-deep/40",
  "danger-solid": "bg-pink text-ink focus-visible:outline-pink-deep",
};

const TOOL_SIZE: Record<ToolSize, string> = {
  sm: "h-9 gap-1.5 px-3.5 text-[0.8125rem] [&_svg]:size-4",
  md: "h-11 gap-2 px-5 text-[0.875rem] [&_svg]:size-[18px]",
  lg: "h-14 gap-2.5 px-6 text-[0.9375rem] [&_svg]:size-5",
};

export function ToolButton({
  tone = "outline",
  size = "md",
  pending = false,
  icon,
  kbd,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: {
  tone?: ToolTone;
  size?: ToolSize;
  /** Spinner in place of the icon, aria-busy, blocks presses. */
  pending?: boolean;
  icon?: React.ReactNode;
  /** A keyboard shortcut shown at the right edge (also set aria-keyshortcuts yourself). */
  kbd?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(
        "inline-flex shrink-0 touch-manipulation select-none items-center justify-center whitespace-nowrap rounded-full font-semibold leading-none tracking-[-0.01em]",
        "transition-[transform,background-color,box-shadow,opacity] duration-150 ease-out",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "enabled:active:scale-[0.97] motion-reduce:enabled:active:scale-100",
        "disabled:opacity-40",
        TOOL_TONE[tone],
        TOOL_SIZE[size],
        className,
      )}
      {...rest}
    >
      {pending ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" strokeWidth={2.4} /> : icon}
      <span className="min-w-0 truncate">{children}</span>
      {kbd && (
        <Kbd tone={tone === "blue" || tone === "ink" ? "dark" : "light"} className="-mr-1.5 ml-1">
          {kbd}
        </Kbd>
      )}
    </button>
  );
}

/** A key cap: "R", "N", "L". */
export function Kbd({ children, tone = "light", className }: { children: React.ReactNode; tone?: "light" | "dark"; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-grid h-6 min-w-6 place-items-center rounded-md px-1.5 font-pixel text-[0.75rem] leading-none",
        tone === "dark" ? "bg-white/15 text-white" : "bg-white text-ink ring-1 ring-inset ring-line",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** An on/off switch. The thumb slides on transform; the track changes colour. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
  pending,
  className,
  hideLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  pending?: boolean;
  className?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className={cn("min-w-0", hideLabel && "sr-only")}>
        <label htmlFor={id} className="block text-[0.9375rem] font-medium leading-snug text-ink">
          {label}
        </label>
        {description && <p className="mt-1 text-[0.8125rem] font-light leading-snug text-ink/65">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-busy={pending || undefined}
        disabled={disabled || pending}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ease-out",
          "focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40",
          checked ? "bg-blue" : "bg-line",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid size-6 place-items-center rounded-full bg-white transition-transform duration-200 ease-out motion-reduce:transition-none",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        >
          {pending && <LoaderCircle className="size-3.5 animate-spin text-ink/60 motion-reduce:animate-none" strokeWidth={2.6} />}
        </span>
      </button>
    </div>
  );
}

/** A row of mutually exclusive pills (radio group). The chosen one is ink. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
  disabled,
  className,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; disabled?: boolean; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (from: number, dir: 1 | -1) => {
    for (let k = 1; k <= options.length; k++) {
      const i = (from + dir * k + options.length) % options.length;
      if (!options[i].disabled) {
        onChange(options[i].value);
        refs.current[i]?.focus();
        return;
      }
    }
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex w-fit max-w-full gap-1 rounded-full bg-paper-dim p-1", className)}>
      {options.map((o, i) => {
        const on = o.value === value;
        // Nothing chosen yet: the first option takes the tab stop so the group stays reachable.
        const tabStop = on || (!options.some((x) => x.value === value) && i === 0);
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={tabStop ? 0 : -1}
            title={o.title}
            disabled={disabled || o.disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className={cn(
              "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold leading-none transition-colors duration-150 ease-out",
              "focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-40",
              size === "sm" ? "h-8 px-3 text-[0.8125rem]" : "h-10 px-4 text-[0.875rem]",
              on ? "bg-ink text-white" : "text-ink/65 hover:bg-white hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Copies `value`, then shows a check for 1.6 s. */
export function CopyButton({
  value,
  label,
  className,
  size = "sm",
}: {
  /** The text, or a function that builds it at click time (e.g. with window.location.origin). */
  value: string | (() => string);
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      aria-label={copied ? `${label}: copied` : label}
      title={label}
      onClick={async () => {
        const text = typeof value === "function" ? value() : value;
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          // Clipboard blocked (http, permissions): select-and-copy fallback.
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand("copy");
          ta.remove();
          if (ok) setCopied(true);
        }
      }}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full bg-white text-ink ring-1 ring-inset ring-line transition-[transform,box-shadow] duration-150 ease-out",
        "hover:ring-ink/30 active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2",
        size === "sm" ? "size-9 [&_svg]:size-4" : "size-11 [&_svg]:size-[18px]",
        className,
      )}
    >
      <span className="relative grid place-items-center">
        <Copy
          aria-hidden
          strokeWidth={2.2}
          className={cn("transition-[opacity,transform] duration-200 ease-out", copied ? "scale-75 opacity-0" : "scale-100 opacity-100")}
        />
        <Check
          aria-hidden
          strokeWidth={2.6}
          className={cn(
            "absolute text-blue transition-[opacity,transform] duration-200 ease-out",
            copied ? "scale-100 opacity-100" : "scale-75 opacity-0",
          )}
        />
      </span>
      <span aria-live="polite" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

/** A section title, as the BeachHack admins name theirs: tiny wide caps in ink, the count in a pink pill, actions on the right. */
export function SectionHead({
  title,
  count,
  children,
  className,
  as: Tag = "h2",
}: {
  title: React.ReactNode;
  count?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  return (
    <div className={cn("flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2", className)}>
      <Tag className="flex items-center gap-2.5 text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em] text-ink">
        {title}
        {count !== undefined && (
          <span className="inline-grid h-6 min-w-6 place-items-center rounded-full bg-pink px-2 font-pixel text-[0.8125rem] tracking-normal text-ink">
            {count}
          </span>
        )}
      </Tag>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
