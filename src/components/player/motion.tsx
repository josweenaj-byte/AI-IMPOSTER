"use client";

import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";

/**
 * Shared motion for the player screens. One idea throughout: things arrive (expo out, a short rise)
 * and leave faster than they came. Reduced motion keeps the fades and drops the movement.
 */
export const EASE_HOUSE = [0.16, 1, 0.3, 1] as const;
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
/** Springs for things a finger touched: settles fast, no visible wobble. */
export const SPRING_TOUCH = { type: "spring", stiffness: 380, damping: 28, mass: 0.8 } as const;

/** A whole phase screen. Keyed by the parent so a new phase crossfades in. */
export function Screen({ children, className, ...rest }: HTMLMotionProps<"section">) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={{ opacity: 0, y: reduce ? 0 : 14 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE_HOUSE } }}
      exit={{ opacity: 0, y: reduce ? 0 : -6, transition: { duration: 0.18, ease: EASE_OUT } }}
      className={className}
      {...rest}
    >
      {children}
    </motion.section>
  );
}

/** One block inside a screen, rising in on a short stagger (`i` × 70 ms after the screen). */
export function Rise({
  i = 0,
  children,
  className,
  as = "div",
}: {
  i?: number;
  children: React.ReactNode;
  className?: string;
  as?: "div" | "li" | "p";
}) {
  const reduce = useReducedMotion();
  const Tag = as === "li" ? motion.li : as === "p" ? motion.p : motion.div;
  return (
    <Tag
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: EASE_HOUSE, delay: 0.08 + i * 0.07 }}
      className={className}
    >
      {children}
    </Tag>
  );
}
