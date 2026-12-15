import { LoaderCircle, WifiOff } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Small status pills (S08's "6 places" / "Free" chips).
 *
 * tone  neutral      paper-dim, ink 70%        ("Lobby", "Round 2")
 *       white        white, for dim/blue/ink grounds
 *       blue         blue-50, blue-deep        ("Correct", "Answered")
 *       pink         pink 25%, ink             ("Finalist", "Rehearsal")
 *       ink          ink, white                ("Locked in")
 *       live         ink with a pulsing pink dot ("Live")
 *       reconnecting paper-dim, slow spinner   (the quiet chip while Realtime falls back to polling)
 *       offline      pink-50, pink-deep, wifi-off icon
 * size  sm (24px) | md (28px)
 *
 * Chips are status, so they render role="status" only when `announce` is set (for the
 * reconnecting chip, say); otherwise they are plain text.
 */
export type ChipTone = "neutral" | "white" | "blue" | "pink" | "ink" | "live" | "reconnecting" | "offline";

const TONE: Record<ChipTone, string> = {
  neutral: "bg-paper-dim text-ink/70",
  white: "bg-white text-ink/75",
  blue: "bg-blue-50 text-blue-deep",
  pink: "bg-pink/25 text-ink",
  ink: "bg-ink text-white",
  live: "bg-ink text-white",
  reconnecting: "bg-paper-dim text-ink-soft",
  offline: "bg-pink-50 text-pink-deep",
};

export function Chip({
  tone = "neutral",
  size = "md",
  icon,
  announce = false,
  className,
  children,
  ...rest
}: {
  tone?: ChipTone;
  size?: "sm" | "md";
  /** A leading icon (lucide, sized by the chip). Live/reconnecting/offline bring their own. */
  icon?: React.ReactNode;
  /** role="status" + aria-live polite, for chips that appear on their own. */
  announce?: boolean;
} & React.HTMLAttributes<HTMLSpanElement>) {
  const lead =
    tone === "live" ? (
      <span aria-hidden className="relative grid size-2 place-items-center">
        <span className="absolute inset-0 rounded-full bg-pink motion-safe:animate-live" />
        <span className="relative size-2 rounded-full bg-pink" />
      </span>
    ) : tone === "reconnecting" ? (
      <LoaderCircle aria-hidden className="motion-safe:animate-[spin_1.4s_linear_infinite]" strokeWidth={2.4} />
    ) : tone === "offline" ? (
      <WifiOff aria-hidden strokeWidth={2.2} />
    ) : (
      icon
    );

  return (
    <span
      role={announce ? "status" : undefined}
      aria-live={announce ? "polite" : undefined}
      className={cn(
        "inline-flex w-fit shrink-0 items-center whitespace-nowrap rounded-full font-medium leading-none",
        size === "sm" ? "h-6 gap-1.5 px-2.5 text-[0.75rem] [&_svg]:size-3" : "h-7 gap-2 px-3 text-[0.8125rem] [&_svg]:size-3.5",
        TONE[tone],
        className,
      )}
      {...rest}
    >
      {lead}
      {children}
    </span>
  );
}
