import { cn } from "@/lib/cn";

/**
 * Type from the S08 site: light Geist with tight negative tracking for headings, one pink Great
 * Vibes word per heading, Geist Pixel Square for kickers and numbers, small caps labels.
 *
 * `ground` is the colour the text sits on. It sets the text colour and picks a pink that still
 * reads there (pink on white/ink, pink-soft on blue, ink on pink).
 */
export type Ground = "light" | "dark" | "blue" | "pink";

const SCRIPT_TONE: Record<Ground, string> = {
  light: "text-pink-script",
  dark: "text-pink",
  blue: "text-pink-soft",
  pink: "text-ink",
};

const INK: Record<Ground, string> = {
  light: "text-ink",
  dark: "text-white",
  blue: "text-white",
  pink: "text-ink",
};

const MUTED: Record<Ground, string> = {
  light: "text-ink/70",
  dark: "text-white/75",
  blue: "text-white/85",
  pink: "text-ink/75",
};

/** One word (or two) in pink Great Vibes, 1.15em so it optically matches the Geist around it. */
export function ScriptWord({
  children,
  ground = "light",
  className,
}: {
  children: React.ReactNode;
  ground?: Ground;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal",
        SCRIPT_TONE[ground],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type HeadingSize = "display" | "xl" | "lg" | "md" | "sm";

const HEADING: Record<HeadingSize, string> = {
  /** Page hero, projector titles. */
  display: "text-[clamp(2.75rem,7vw,6rem)] leading-[1] tracking-[-0.05em]",
  /** Section heads. */
  xl: "text-[clamp(2.25rem,5.2vw,5rem)] leading-[0.98] tracking-[-0.045em]",
  /** Card titles, phone screen titles. */
  lg: "text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.05] tracking-[-0.035em]",
  md: "text-[clamp(1.375rem,2.2vw,1.75rem)] leading-[1.1] tracking-[-0.03em]",
  sm: "text-[1.25rem] leading-tight tracking-[-0.025em]",
};

/**
 * A light Geist heading. Pass `script="imposter"` with `children="Find the imposter image"` and that
 * word is set in pink script. If `children` isn't a plain string (or the word isn't in it), the
 * children render untouched, so you can also place a <ScriptWord> yourself.
 * Great Vibes reads best on a lowercase word ("imposter", "fake", "here"); its capitals are very
 * ornate, so avoid scripting "AI".
 */
export function Heading({
  as: Tag = "h2",
  size = "xl",
  script,
  ground = "light",
  align,
  className,
  children,
  ...rest
}: {
  as?: "h1" | "h2" | "h3" | "h4" | "p";
  size?: HeadingSize;
  script?: string;
  ground?: Ground;
  align?: "left" | "center";
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLHeadingElement>, "children">) {
  let body: React.ReactNode = children;
  if (script && typeof children === "string") {
    const at = children.indexOf(script);
    if (at !== -1) {
      body = (
        <>
          {children.slice(0, at)}
          <ScriptWord ground={ground}>{script}</ScriptWord>
          {children.slice(at + script.length)}
        </>
      );
    }
  }
  return (
    <Tag
      className={cn(
        "text-balance font-light",
        HEADING[size],
        INK[ground],
        align === "center" && "text-center",
        className,
      )}
      {...rest}
    >
      {body}
    </Tag>
  );
}

/** The lead paragraph under a heading: light, 70% ink, comfortable measure. */
export function Lead({
  ground = "light",
  className,
  children,
  ...rest
}: { ground?: Ground } & React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "max-w-[46ch] text-pretty text-[clamp(1.0625rem,1.4vw,1.3125rem)] font-light leading-[1.45]",
        MUTED[ground],
        className,
      )}
      {...rest}
    >
      {children}
    </p>
  );
}

/**
 * The pixel kicker above a heading ("ROUND 2 · PICK THE AI"). `dot` adds the S08 pink square.
 */
export function Eyebrow({
  ground = "light",
  dot = false,
  className,
  children,
  ...rest
}: { ground?: Ground; dot?: boolean } & React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 font-pixel text-[0.8125rem] uppercase leading-none tracking-[0.04em]",
        ground === "light" ? "text-ink" : INK[ground],
        className,
      )}
      {...rest}
    >
      {dot && <span aria-hidden className={cn("size-[0.45em] shrink-0", ground === "pink" ? "bg-ink" : "bg-pink")} />}
      {children}
    </p>
  );
}

/** Small caps label in Geist (table heads, field groups, "Players"). */
export function Label({
  ground = "light",
  as: Tag = "span",
  className,
  children,
  ...rest
}: { ground?: Ground; as?: "span" | "p" | "dt" | "h2" | "h3" | "h4" | "div" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cn("text-[0.75rem] font-medium uppercase leading-none tracking-[0.14em]", MUTED[ground], className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}
