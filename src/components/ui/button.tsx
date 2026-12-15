import Link from "next/link";
import { ChevronRight, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The S08 pill: a full pill, the label, and a round disc carrying a ">" chevron. No colour change
 * on hover (owner rule on the S08 site): the chevron nudges right on hover (fine pointers only,
 * Tailwind 4's hover variant is already gated on `(hover: hover)`), and the pill presses to 0.98.
 *
 * tone  blue  blue pill, white disc   (default; for white grounds)
 *       ink   black pill, white disc  (white grounds, secondary weight)
 *       light white pill, ink disc    (blue / ink / pink grounds)
 *       pink  pink pill, ink disc     (celebration moments; ink text, 9:1)
 *       quiet paper-dim pill, white disc (low-emphasis actions on white)
 * size  md 48px tall, lg 64px tall. Both clear the 44px touch target.
 *
 * Renders a Next <Link> when `href` is given (and not disabled/loading), otherwise a <button>.
 */
export type ButtonTone = "blue" | "ink" | "light" | "pink" | "quiet";
export type ButtonSize = "md" | "lg";

type Common = {
  tone?: ButtonTone;
  size?: ButtonSize;
  /** Shows a spinner in the disc, sets aria-busy and blocks presses. The label stays put. */
  loading?: boolean;
  /** Replace the chevron with another icon, or pass `null` for a disc-less pill. */
  icon?: React.ReactNode | null;
  /** Stretch to the container width (label left, disc right). */
  block?: boolean;
  className?: string;
  children: React.ReactNode;
};

type AsButton = Common &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, keyof Common> & { href?: undefined };
type AsLink = Common &
  Omit<React.ComponentProps<typeof Link>, keyof Common | "href"> & { href: string; disabled?: boolean };

export type ButtonProps = AsButton | AsLink;

const TONES: Record<ButtonTone, { pill: string; disc: string }> = {
  blue: { pill: "bg-blue text-white focus-visible:outline-blue", disc: "bg-white text-blue" },
  ink: { pill: "bg-ink text-white focus-visible:outline-ink", disc: "bg-white text-ink" },
  light: { pill: "bg-white text-ink focus-visible:outline-white", disc: "bg-ink text-white" },
  pink: { pill: "bg-pink text-ink focus-visible:outline-pink-deep", disc: "bg-ink text-pink" },
  quiet: { pill: "bg-paper-dim text-ink focus-visible:outline-blue", disc: "bg-white text-ink" },
};

const SIZES: Record<ButtonSize, { pill: string; pillNoDisc: string; disc: string; icon: string }> = {
  md: {
    pill: "min-h-12 gap-3 py-1.5 pl-5 pr-1.5 text-[15px]",
    pillNoDisc: "min-h-12 px-6 py-1.5 text-[15px]",
    disc: "size-9",
    icon: "size-[18px]",
  },
  lg: {
    pill: "min-h-16 gap-4 py-2 pl-7 pr-2 text-[1.125rem]",
    pillNoDisc: "min-h-16 px-8 py-2 text-[1.125rem]",
    disc: "size-12",
    icon: "size-[22px]",
  },
};

export function Button(props: ButtonProps) {
  const { tone = "blue", size = "md", loading = false, icon, block, className, children, ...rest } = props;
  const t = TONES[tone];
  const s = SIZES[size];
  const hasDisc = icon !== null;
  const disabled = Boolean(rest.disabled) || loading;

  const classes = cn(
    "group relative inline-flex select-none items-center rounded-full font-semibold leading-tight tracking-[-0.01em]",
    "touch-manipulation transition-[transform,opacity] duration-150 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2",
    "enabled:active:scale-[0.98] [&[href]]:active:scale-[0.98] motion-reduce:active:scale-100",
    hasDisc ? s.pill : s.pillNoDisc,
    block ? "w-full justify-between" : hasDisc ? "" : "justify-center",
    t.pill,
    disabled && "opacity-45",
    className,
  );

  const content = (
    <>
      <span className={cn("min-w-0", !hasDisc && "w-full text-center")}>{children}</span>
      {hasDisc && (
        <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full", s.disc, t.disc)}>
          {loading ? (
            <LoaderCircle className={cn(s.icon, "animate-spin motion-reduce:animate-none")} strokeWidth={2.4} />
          ) : (
            (icon ?? (
              <ChevronRight
                className={cn(
                  s.icon,
                  "translate-x-px transition-transform duration-300 ease-out group-hover:translate-x-[4px]",
                  disabled && "group-hover:translate-x-px",
                )}
                strokeWidth={2.4}
              />
            ))
          )}
        </span>
      )}
      {loading && !hasDisc && <span className="sr-only"> (working)</span>}
    </>
  );

  if (typeof rest.href === "string" && !disabled) {
    const { href, disabled: _d, ...linkRest } = rest as AsLink;
    void _d;
    return (
      <Link href={href} className={classes} {...linkRest}>
        {content}
      </Link>
    );
  }

  const { type = "button", disabled: _disabled, href: _href, ...buttonRest } = rest as AsButton & { href?: string };
  void _disabled;
  void _href;
  return (
    <button type={type} disabled={disabled} aria-busy={loading || undefined} className={classes} {...buttonRest}>
      {content}
    </button>
  );
}

/**
 * A round icon-only button (close, zoom, back). 44px, same tones and press as Button.
 * `label` is required: it becomes the accessible name.
 */
export function IconButton({
  label,
  tone = "quiet",
  className,
  children,
  type = "button",
  ...rest
}: { label: string; tone?: ButtonTone } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid size-11 shrink-0 touch-manipulation select-none place-items-center rounded-full",
        "transition-transform duration-150 ease-out enabled:active:scale-[0.94] motion-reduce:active:scale-100",
        "focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-45",
        TONES[tone].pill,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
