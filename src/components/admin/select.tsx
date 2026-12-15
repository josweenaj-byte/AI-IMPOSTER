"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/** A native <select> dressed like the kit's Field: label above, hairline box, blue focus ring. */
export function Select({
  label,
  hint,
  hideLabel,
  className,
  size = "md",
  children,
  id: idProp,
  ...rest
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  hideLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size" | "className">) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className={cn("text-[0.9375rem] font-medium leading-tight text-ink", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={cn(
            "block w-full min-w-0 appearance-none rounded-[1rem] bg-white pl-4 pr-11 text-ink ring-1 ring-inset ring-line",
            "outline-none transition-shadow duration-150 ease-out focus:ring-2 focus:ring-blue disabled:bg-paper-dim disabled:text-ink/50",
            size === "sm" ? "h-10 text-[0.875rem]" : "h-12 text-[1rem]",
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-ink/60" strokeWidth={2.2} />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-[0.8125rem] font-light leading-snug text-ink/65">
          {hint}
        </p>
      )}
    </div>
  );
}
