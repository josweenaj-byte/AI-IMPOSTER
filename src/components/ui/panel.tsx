import { cn } from "@/lib/cn";

/**
 * A rounded colour field, the S08 site's main surface. White panels carry a hairline so they
 * still read on a white ground; the others are flat colour. Text colour follows the tone.
 *
 * tone    white | ink | blue | pink | dim (paper-dim, the quiet tile)
 * radius  tile 20px | panel 28px (default) | stage 40px
 * padding none | sm | md (default) | lg, all fluid
 */
export type PanelTone = "white" | "ink" | "blue" | "pink" | "dim";
export type PanelRadius = "tile" | "panel" | "stage";
export type PanelPadding = "none" | "sm" | "md" | "lg";

const TONE: Record<PanelTone, string> = {
  white: "bg-white text-ink ring-1 ring-inset ring-line",
  ink: "bg-ink text-white",
  blue: "bg-blue text-white",
  pink: "bg-pink text-ink",
  dim: "bg-paper-dim text-ink",
};

const RADIUS: Record<PanelRadius, string> = {
  tile: "rounded-tile",
  panel: "rounded-panel",
  stage: "rounded-stage",
};

const PADDING: Record<PanelPadding, string> = {
  none: "",
  sm: "p-[clamp(0.875rem,2vw,1.25rem)]",
  md: "p-[clamp(1.25rem,2.6vw,2.25rem)]",
  lg: "p-[clamp(1.75rem,4vw,3.5rem)]",
};

export type PanelProps<T extends React.ElementType = "div"> = {
  as?: T;
  tone?: PanelTone;
  radius?: PanelRadius;
  padding?: PanelPadding;
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentPropsWithoutRef<T>, "as" | "className" | "children">;

export function Panel<T extends React.ElementType = "div">({
  as,
  tone = "white",
  radius = "panel",
  padding = "md",
  className,
  children,
  ...rest
}: PanelProps<T>) {
  const Tag: React.ElementType = as ?? "div";
  return (
    <Tag
      data-tone={tone}
      className={cn("relative isolate overflow-hidden", TONE[tone], RADIUS[radius], PADDING[padding], className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}
