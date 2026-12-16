"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { AVATAR_IDS, Avatar } from "./avatar";
import { RoomGrid } from "./room-grid";

/**
 * The 404: one white screen in a room of hairlines. A player face sits in the middle; a big "4",
 * "0", "4" land one by one around it and the face turns to look at each as it arrives, then
 * settles. Under it the title, one line and the way back.
 */

/** The three digits, each at its own spot around the face (phones: an arc over the head). */
const DIGITS = [
  { ch: "4", at: "left-[4%] top-[4%] md:left-[8%] md:top-[24%] md:text-[clamp(10rem,18vw,17rem)]" },
  { ch: "0", at: "left-1/2 top-0 -translate-x-1/2 md:text-[clamp(7rem,10.5vw,10rem)]" },
  { ch: "4", at: "right-[4%] top-[9%] md:right-[8%] md:top-[36%] md:text-[clamp(10rem,18vw,17rem)]" },
] as const;
/** When each digit lands, s after first paint. */
const ARRIVE = [0.45, 1.15, 1.85];
/**
 * The face's look, as keyframes: centre, left as the first 4 lands, up at the 0, right at the last
 * 4, then back to centre. Driven by motion's own clock (no timers), so it plays the same on any load.
 */
const LOOK_AT = [0, 0.45, 0.7, 1.15, 1.4, 1.85, 2.1, 2.75, 3.05];
const LOOK = {
  rotate: [0, 0, -12, -12, 0, 0, 12, 12, 0],
  x: [0, 0, -10, -10, 0, 0, 10, 10, 0],
  y: [0, 0, 0, 0, -12, -12, 0, 0, 0],
};
const LOOK_FOR = LOOK_AT[LOOK_AT.length - 1];
const EASE = [0.23, 1, 0.32, 1] as const;
const FACE = AVATAR_IDS[1];

export function LostScreen({
  title,
  script,
  body,
  action = { href: "/", label: "Back to the start" },
}: {
  /** The title; `script` is its last word, set in the script face. */
  title: string;
  script: string;
  body: string;
  action?: { href: string; label: string };
}) {
  const reduce = useReducedMotion();

  return (
    <section aria-labelledby="lost-title" className="relative flex min-h-svh flex-col overflow-x-hidden bg-white text-ink">
      <RoomGrid />

      {/* The face and the 404 around it: the whole width, as tall as the words leave room for. */}
      <div className="relative mt-[max(1.25rem,3.5vh)] min-h-[22rem] w-full flex-1">
        <p aria-hidden className="absolute inset-0 select-none">
          {DIGITS.map((d, i) => (
            <motion.span
              key={i}
              className={`absolute font-pixel text-[clamp(6rem,30vw,10rem)] font-medium leading-[0.8] text-ink ${d.at}`}
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: ARRIVE[i] }}
            >
              {d.ch}
            </motion.span>
          ))}
        </p>

        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 md:top-1/2">
          {/* Bob in place; the inner layer does the looking. */}
          <motion.div
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 3.4, ease: "easeInOut", repeat: Infinity }}
          >
            <motion.div
              initial={reduce ? false : { opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
            >
              <motion.div
                animate={reduce ? undefined : LOOK}
                transition={{ duration: LOOK_FOR, times: LOOK_AT.map((t) => t / LOOK_FOR), ease: EASE }}
              >
                <Avatar id={FACE} size={176} className="md:hidden" />
                <Avatar id={FACE} size={232} className="hidden md:inline-block" />
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </div>

      <div className="relative z-[1] mx-auto flex w-full max-w-[40rem] flex-col md:max-w-[64rem] items-center px-4 pb-[max(2.25rem,env(safe-area-inset-bottom))] text-center md:pb-14">
        <h1 id="lost-title" className="text-balance text-[clamp(2.5rem,min(7vw,9vh),4.75rem)] font-light leading-[1.02] tracking-[-0.04em]">
          {title.slice(0, title.length - script.length).trimEnd()}{" "}
          <span className="font-script text-[1.3em] font-normal leading-[0.7] tracking-normal text-pink-script">{script}</span>
        </h1>
        <p className="mt-4 max-w-[34ch] text-balance text-[1rem] font-light leading-relaxed text-ink/70 md:text-[1.125rem]">{body}</p>
        <div className="mt-7 flex justify-center">
          <Link
            href={action.href}
            className="group inline-flex min-h-14 select-none items-center gap-3 rounded-full bg-ink py-2 pl-8 pr-2 text-[1.0625rem] font-semibold text-white transition-transform duration-150 ease-out active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:active:scale-100"
          >
            {action.label}
            <span aria-hidden className="grid size-10 place-items-center rounded-full bg-white text-ink">
              <svg
                viewBox="0 0 16 16"
                className="size-5 transition-transform duration-200 ease-out group-hover:translate-x-[3px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
