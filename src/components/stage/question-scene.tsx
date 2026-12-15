"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ProtectedImage } from "@/components/protect/protected-image";
import { Countdown } from "@/components/ui/countdown";
import { PixelNumber } from "@/components/ui/pixel-number";
import { imageSlots, questionImageUrl } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import type { PublicStateRow, Slot } from "@/lib/game/types";
import { CountUpOnce, EXPO, ROUND_NAME, StageEyebrow, gsap, questionNumber, useGSAP, useStageNow } from "./stage-kit";

/**
 * QUESTION and REVEAL on one scene, so the answer lands on the pictures people were studying.
 *
 * Layout (1920×1080): a 440 px rail on the left (round, question number, prompt, then the timer
 * and "locked in" counter; at the reveal, the verdict, vote bars and explanation), and the images
 * filling the rest at the largest size their count allows. Images are drawn with fit="contain" on
 * an ink tile, never cropped, so the tell (hands, text, edges) is always on screen.
 *
 * Round 4 is the finale: the whole stage turns ink with pink accents.
 */
export function QuestionScene({
  code,
  state,
  joinHost,
  reduce,
}: {
  code: string;
  state: PublicStateRow;
  joinHost: string;
  reduce: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const finale = state.current_round === 4;
  const dark = finale;
  const reveal = state.phase === "REVEAL" ? state.reveal : null;
  const binary = state.active_type === "binary";
  const slots = imageSlots(state);
  const { n, total } = questionNumber(state);

  // Entrance: rail copy rises, the prompt unmasks line by line, the images wipe up in sequence.
  useGSAP(
    () => {
      if (reduce) {
        gsap.from("[data-in]", { opacity: 0, duration: 0.35, ease: "power1.out", clearProps: "opacity" });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-in='meta']", { y: 18, opacity: 0, duration: 0.7, stagger: 0.06 })
        .from("[data-in='prompt']", { yPercent: 105, duration: 1.0 }, 0.08)
        .from("[data-in='tile']", { clipPath: "inset(100% 0% 0% 0% round 30px)", duration: 1.05, stagger: 0.09, ease: "expo.inOut" }, 0.1)
        .from("[data-in='tile-inner']", { scale: 1.08, duration: 1.4, stagger: 0.09 }, 0.1)
        .from("[data-in='badge']", { scale: 0.7, opacity: 0, duration: 0.6, stagger: 0.07, ease: "back.out(1.7)" }, 0.75)
        .from("[data-in='timer']", { scale: 0.9, opacity: 0, duration: 0.9 }, 0.3);
    },
    { scope: root },
  );

  return (
    <div ref={root} className={cn("absolute inset-0 grid grid-cols-[440px_1fr] gap-12 p-14", dark ? "text-white" : "text-ink")}>
      <Rail state={state} n={n} total={total} dark={dark} reduce={reduce} joinHost={joinHost} binary={binary} />
      <Images code={code} state={state} slots={slots} binary={binary} correct={reveal?.correctSlot ?? null} dark={dark} reduce={reduce} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Rail
// ------------------------------------------------------------------------------------------------

function Rail({
  state,
  n,
  total,
  dark,
  reduce,
  joinHost,
  binary,
}: {
  state: PublicStateRow;
  n: number;
  total: number;
  dark: boolean;
  reduce: boolean;
  joinHost: string;
  binary: boolean;
}) {
  const revealed = state.phase === "REVEAL" && state.reveal;
  const muted = dark ? "text-white/55" : "text-ink/60";

  return (
    <aside className="flex min-h-0 flex-col">
      <div data-in="meta" className="flex items-center justify-between gap-4">
        <StageEyebrow tone={dark ? "ink" : "light"}>AI Imposter</StageEyebrow>
        {state.rehearsal && (
          <span className="inline-flex h-8 items-center rounded-full bg-pink px-4 text-[15px] font-medium text-ink">Rehearsal</span>
        )}
      </div>

      <div data-in="meta" className="mt-12">
        <p className={cn("text-[20px] font-medium uppercase tracking-[0.16em]", dark ? "text-pink" : "text-blue")}>
          {state.current_round === 4
            ? "Finale · finalists only"
            : `Round ${state.current_round} · ${ROUND_NAME[state.current_round] ?? ""}`}
        </p>
        <p className="mt-4 flex items-baseline gap-3 font-pixel leading-none">
          <span style={{ fontSize: 64 }} className="font-medium">
            {String(n).padStart(2, "0")}
          </span>
          <span className={cn("text-[30px]", muted)}>/ {String(total).padStart(2, "0")}</span>
        </p>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {revealed ? (
          <motion.div
            key="reveal"
            className="mt-10 flex min-h-0 flex-1 flex-col"
            initial={{ opacity: 0, y: reduce ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <RevealPanel state={state} dark={dark} reduce={reduce} binary={binary} />
          </motion.div>
        ) : (
          <motion.div
            key="ask"
            className="mt-8 flex min-h-0 flex-1 flex-col"
            exit={{ opacity: 0, y: reduce ? 0 : -12, transition: { duration: 0.25, ease: [0.23, 1, 0.32, 1] } }}
          >
            <h2 className="overflow-hidden pb-1">
              <span
                data-in="prompt"
                className="line-clamp-4 block text-balance font-light"
                style={{ fontSize: 50, lineHeight: 1.06, letterSpacing: "-0.04em" }}
              >
                {state.active_prompt || (binary ? "AI or human?" : "Which one is the AI?")}
              </span>
            </h2>
            <VoteHint state={state} binary={binary} dark={dark} />
            <div className="mt-auto">
              <Timer state={state} dark={dark} />
              <LockedIn state={state} dark={dark} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <p data-in="meta" className={cn("mt-8 flex items-baseline gap-3 text-[18px] font-light", muted)}>
        Join at {joinHost}
        <span className={cn("font-pixel text-[22px]", dark ? "text-white/80" : "text-ink/80")}>{state.code}</span>
      </p>
    </aside>
  );
}

/** What to press on the phone: the two binary answers, or the slot letters. */
function VoteHint({ state, binary, dark }: { state: PublicStateRow; binary: boolean; dark: boolean }) {
  const letters = state.active_options.map((o) => o.slot);
  return (
    <div data-in="meta" className="mt-8">
      <p className={cn("text-[17px] font-medium uppercase tracking-[0.16em]", dark ? "text-white/55" : "text-ink/60")}>
        Answer on your phone
      </p>
      <div className="mt-4 flex gap-3">
        {binary ? (
          <>
            <span className="inline-flex h-14 items-center rounded-full bg-pink px-6 font-pixel text-[28px] text-ink">AI</span>
            <span className="inline-flex h-14 items-center rounded-full bg-blue px-6 font-pixel text-[28px] text-white">HUMAN</span>
          </>
        ) : (
          letters.map((l) => (
            <span
              key={l}
              className={cn(
                "grid size-14 place-items-center rounded-[16px] font-pixel text-[30px]",
                dark ? "bg-white/10 text-white" : "bg-paper-dim text-ink",
              )}
            >
              {l}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function Timer({ state, dark }: { state: PublicStateRow; dark: boolean }) {
  const now = useStageNow();
  const totalMs = Math.max(1, state.question_duration_sec * 1000);
  const ends = state.question_ends_at ? new Date(state.question_ends_at).getTime() : 0;
  const remainingMs = state.timer_expired ? 0 : now === 0 || !ends ? totalMs : Math.max(0, ends - now);
  const running = state.phase === "QUESTION" && !state.timer_expired && remainingMs > 0;

  return (
    <div data-in="timer" className="flex items-center gap-8">
      <Countdown remainingMs={remainingMs} totalMs={totalMs} running={running} size={252} ground={dark ? "dark" : "light"} />
      {!running && remainingMs === 0 && (
        <p className={cn("text-[34px] font-light leading-tight tracking-[-0.03em]", dark ? "text-white" : "text-ink")}>
          Time&apos;s
          <br />
          up
        </p>
      )}
    </div>
  );
}

function LockedIn({ state, dark }: { state: PublicStateRow; dark: boolean }) {
  const eligible = Math.max(state.eligible_count, state.answered_count);
  const frac = eligible > 0 ? Math.min(1, state.answered_count / eligible) : 0;
  return (
    <div className="mt-10">
      <div className="flex items-baseline justify-between">
        <p className="flex items-baseline gap-2 font-pixel leading-none">
          <PixelNumber value={state.answered_count} countUp style={{ fontSize: 56 }} />
          <span className={cn("text-[30px]", dark ? "text-white/55" : "text-ink/60")}>/ {eligible}</span>
        </p>
        <p className={cn("text-[18px] font-medium uppercase tracking-[0.14em]", dark ? "text-white/60" : "text-ink/60")}>Locked in</p>
      </div>
      <div className={cn("mt-4 h-2 overflow-hidden rounded-full", dark ? "bg-white/15" : "bg-line")}>
        <div
          className={cn(
            "h-full origin-left rounded-full transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]",
            dark ? "bg-pink" : "bg-blue",
          )}
          style={{ transform: `scaleX(${frac})` }}
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Reveal
// ------------------------------------------------------------------------------------------------

function RevealPanel({ state, dark, reduce, binary }: { state: PublicStateRow; dark: boolean; reduce: boolean; binary: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const reveal = state.reveal!;
  const correct = reveal.correctSlot;
  const order: Slot[] = binary ? ["AI", "HUMAN"] : state.active_options.map((o) => o.slot);
  const totalVotes = order.reduce((sum, s) => sum + (reveal.voteCounts[s] ?? 0), 0);
  const isHuman = correct === "HUMAN";

  useGSAP(
    () => {
      if (reduce) return;
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-verdict]", { scale: 1.25, opacity: 0, rotate: -6, duration: 0.7, ease: "back.out(1.6)" }, 0.1)
        .from("[data-verdict-text]", { y: 16, opacity: 0, duration: 0.7 }, 0.25)
        .from("[data-bar]", { scaleX: 0, duration: 1.0, stagger: 0.08 }, 0.35)
        .from("[data-bar-row]", { opacity: 0, y: 10, duration: 0.6, stagger: 0.08 }, 0.3)
        .from("[data-explain]", { opacity: 0, y: 12, duration: 0.7 }, 0.7);
    },
    { scope: root },
  );

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-6">
        <span
          data-verdict
          className={cn(
            "grid h-[132px] shrink-0 place-items-center rounded-[28px] px-7 font-pixel font-medium leading-none",
            isHuman ? "bg-blue text-white" : "bg-pink text-ink",
            binary ? "min-w-[132px]" : "w-[132px]",
          )}
          style={{ fontSize: binary && isHuman ? 54 : 92 }}
        >
          {binary ? (isHuman ? "HUMAN" : "AI") : correct}
        </span>
        {!binary && (
          <p data-verdict-text className="text-[38px] font-light leading-[1.05] tracking-[-0.035em]">
            was the AI{" "}
            <span className={cn("inline-block font-script text-[1.2em] font-normal tracking-normal", dark ? "text-pink" : "text-pink")}>
              imposter
            </span>
          </p>
        )}
      </div>
      {binary && (
        <p data-verdict-text className="mt-6 text-[38px] font-light leading-[1.05] tracking-[-0.035em]">
          {isHuman ? (
            <>
              A real <span className={cn("inline-block font-script text-[1.2em] font-normal tracking-normal", dark ? "text-pink" : "text-pink-script")}>human</span> made this
            </>
          ) : (
            <>
              An <span className={cn("inline-block font-script text-[1.2em] font-normal tracking-normal", dark ? "text-pink" : "text-pink-script")}>imposter</span>, made by AI
            </>
          )}
        </p>
      )}

      <p data-verdict-text className={cn("mt-8 flex items-baseline gap-3 text-[24px] font-light", dark ? "text-white/70" : "text-ink/60")}>
        <CountUpOnce
          value={reveal.voteCounts[correct] ?? 0}
          delay={0.3}
          reduce={reduce}
          className={cn("font-pixel text-[40px]", dark ? "text-white" : "text-ink")}
        />
        of {totalVotes} got it right
      </p>

      <ul aria-label="How the room voted" className="mt-5 flex flex-col gap-4">
        {order.map((slot) => {
          const votes = reveal.voteCounts[slot] ?? 0;
          const frac = totalVotes > 0 ? votes / totalVotes : 0;
          const right = slot === correct;
          return (
            <li key={slot} data-bar-row className="grid grid-cols-[92px_1fr_64px] items-center gap-4">
              <span
                className={cn(
                  "font-pixel text-[26px] leading-none",
                  right ? (isHuman ? (dark ? "text-white" : "text-blue") : dark ? "text-pink" : "text-pink-deep") : dark ? "text-white/60" : "text-ink/60",
                )}
              >
                {slot === "HUMAN" ? "Human" : slot}
              </span>
              <span className={cn("relative h-9 overflow-hidden rounded-full", dark ? "bg-white/10" : "bg-paper-dim")}>
                <span
                  data-bar
                  className={cn(
                    "absolute inset-y-0 left-0 w-full origin-left rounded-full",
                    right ? (isHuman ? "bg-blue" : "bg-pink") : dark ? "bg-white/35" : "bg-ink/20",
                  )}
                  style={{ transform: `scaleX(${Math.max(frac, votes > 0 ? 0.04 : 0)})` }}
                />
              </span>
              <CountUpOnce
                value={votes}
                delay={0.35}
                reduce={reduce}
                className={cn("text-right font-pixel text-[32px] leading-none", right ? "" : dark ? "text-white/70" : "text-ink/60")}
              />
            </li>
          );
        })}
      </ul>

      {reveal.explanation && (
        <p
          data-explain
          className={cn("mt-8 line-clamp-4 text-pretty text-[24px] font-light leading-[1.35]", dark ? "text-white/75" : "text-ink/70")}
        >
          {reveal.explanation}
        </p>
      )}

      <AutoNext state={state} dark={dark} />
    </div>
  );
}

/** The quiet "next question in…" line while an auto-run round waits on its reveal. */
function AutoNext({ state, dark }: { state: PublicStateRow; dark: boolean }) {
  const now = useStageNow();
  if (!state.auto_run || !state.auto_next_at) return null;
  const at = new Date(state.auto_next_at).getTime();
  const left = now === 0 ? null : Math.max(0, Math.ceil((at - now) / 1000));
  const r = String(state.current_round);
  const roundDone = (state.progress.completed[r] ?? 0) >= (state.progress.totals[r] ?? 0);
  const what = roundDone ? (state.current_round === 4 ? "The podium" : "Standings") : "Next question";
  return (
    <p className={cn("mt-auto flex items-baseline gap-3 pt-6 text-[22px] font-light", dark ? "text-white/60" : "text-ink/60")}>
      {left === 0 ? `${what} coming up` : `${what} in`}
      {left !== null && left > 0 && <span className={cn("font-pixel text-[28px]", dark ? "text-white" : "text-ink")}>{left}</span>}
    </p>
  );
}

// ------------------------------------------------------------------------------------------------
// Images
// ------------------------------------------------------------------------------------------------

function Images({
  code,
  state,
  slots,
  binary,
  correct,
  dark,
  reduce,
}: {
  code: string;
  state: PublicStateRow;
  slots: ("A" | "B" | "C" | "D")[];
  binary: boolean;
  correct: Slot | null;
  dark: boolean;
  reduce: boolean;
}) {
  const grid = slots.length >= 3 ? "grid-cols-2 grid-rows-2" : slots.length === 2 ? "grid-cols-2 grid-rows-1" : "grid-cols-1 grid-rows-1";
  return (
    <div className={cn("grid min-h-0 gap-x-8 gap-y-6", grid)}>
      {slots.map((slot) => {
        const src = questionImageUrl(code, state, slot);
        const isCorrect = correct !== null && (binary || slot === correct);
        const dim = correct !== null && !binary && slot !== correct;
        return (
          <Tile
            key={slot}
            slot={slot}
            src={src}
            label={binary ? "The picture" : `Picture ${slot}`}
            letter={binary ? null : slot}
            side={binary ? "none" : slots.length === 2 ? "top" : "left"}
            correct={isCorrect}
            dim={dim}
            stamp={correct === null ? null : binary ? (correct === "HUMAN" ? "human" : "ai") : slot === correct ? "ai" : null}
            dark={dark}
            reduce={reduce}
          />
        );
      })}
    </div>
  );
}

/**
 * One picture: a label row (slot letter, and the stamp at the reveal) above the image, so nothing
 * is ever drawn over the picture itself. The image box takes the picture's own shape (4:3 until
 * it loads), capped by the cell; the reveal ring sits outside the box for the same reason.
 */
/** The slot label sits above the picture (2-up: width-limited cells), beside it (2×2: height-limited
 * cells, where the spare room is horizontal), or nowhere (the single binary picture). */
type LabelSide = "top" | "left" | "none";
const LABEL = 56;
const LABEL_GAP = 18;

/**
 * One picture. Nothing is ever drawn over the image: the slot letter and the reveal stamp live in
 * the label strip, and the reveal ring sits outside the picture. The picture box takes the
 * image's own shape (4:3 until it loads) at the largest size the cell allows (sized with
 * container query units against the cell), and the image is drawn "contain" inside it.
 */
function Tile({
  slot,
  src,
  label,
  letter,
  side,
  correct,
  dim,
  stamp,
  dark,
  reduce,
}: {
  slot: string;
  src: string | null;
  label: string;
  letter: string | null;
  side: LabelSide;
  correct: boolean;
  dim: boolean;
  stamp: "ai" | "human" | null;
  dark: boolean;
  reduce: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(4 / 3);

  // The stamp lands like a rubber stamp: a touch big and rotated, then settles; the ring closes in.
  useGSAP(
    () => {
      if (!stamp) return;
      if (reduce) {
        gsap.from("[data-stamp], [data-ring]", { opacity: 0, duration: 0.3 });
        return;
      }
      gsap.from("[data-stamp]", { scale: 1.5, opacity: 0, rotate: -10, duration: 0.65, ease: "back.out(1.5)", delay: 0.15 });
      gsap.from("[data-ring]", { opacity: 0, scale: 1.04, duration: 0.8, ease: EXPO });
    },
    { scope: root, dependencies: [stamp], revertOnUpdate: true },
  );

  const strip = LABEL + LABEL_GAP;
  const boxWidth =
    side === "top"
      ? `min(100cqw, calc((100cqh - ${strip}px) * ${aspect}))`
      : side === "left"
        ? `min(calc(100cqw - ${strip}px), calc(100cqh * ${aspect}))`
        : `min(100cqw, calc(100cqh * ${aspect}))`;

  const badge = letter && (
    <span
      data-in="badge"
      className={cn(
        "grid size-14 shrink-0 place-items-center rounded-[16px] font-pixel text-[36px] font-medium leading-none transition-colors duration-500",
        correct ? "bg-pink text-ink" : dark ? "bg-white text-ink" : "bg-ink text-white",
      )}
    >
      {letter}
    </span>
  );

  const stampEl = stamp && side !== "none" && (
    <span
      data-stamp
      className={cn(
        "inline-flex shrink-0 items-center justify-center leading-none",
        side === "top" ? "h-14 gap-3 rounded-full px-6" : "size-14 rounded-[16px]",
        stamp === "ai" ? "bg-pink text-ink" : "bg-blue text-white",
      )}
    >
      <span className={cn("font-pixel font-medium", side === "top" ? "text-[32px]" : "text-[26px]")}>{stamp === "ai" ? "AI" : "HUMAN"}</span>
      {stamp === "ai" && side === "top" && <span className="font-script text-[38px] leading-none">imposter</span>}
    </span>
  );

  const picture = (
    <div className="relative shrink-0" style={{ width: boxWidth, aspectRatio: aspect }}>
      {correct && (
        <div
          data-ring
          aria-hidden
          className={cn(
            "pointer-events-none absolute -inset-[11px] rounded-[42px] border-[7px]",
            stamp === "human" ? "border-blue" : "border-pink",
          )}
        />
      )}
      <div
        data-in="tile"
        className={cn("absolute inset-0 overflow-hidden rounded-[30px]", dark ? "bg-[#161616] ring-1 ring-inset ring-white/10" : "bg-ink")}
      >
        <div data-in="tile-inner" className="absolute inset-0">
          {src && (
            <ProtectedImage
              src={src}
              alt={label}
              fit="contain"
              ground="dark"
              className="absolute inset-0 bg-transparent"
              onLoad={({ width, height }) => width > 0 && height > 0 && setAspect(width / height)}
            />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={root}
      data-slot={slot}
      data-correct={correct || undefined}
      className={cn(
        // A size container, so the picture can be sized against the cell (cqw/cqh) above.
        "flex min-h-0 min-w-0 items-center justify-center [container-type:size]",
        "transition-[opacity,scale] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]",
        dim && (reduce ? "opacity-30" : "scale-[0.97] opacity-25"),
      )}
    >
      {side === "top" ? (
        <div className="flex flex-col" style={{ width: boxWidth, gap: LABEL_GAP }}>
          <div className="flex items-center justify-between gap-4" style={{ height: LABEL }}>
            {badge}
            {stampEl}
          </div>
          {picture}
        </div>
      ) : side === "left" ? (
        <div className="flex items-start" style={{ gap: LABEL_GAP }}>
          <div className="flex flex-col gap-3">
            {badge}
            {stampEl}
          </div>
          {picture}
        </div>
      ) : (
        picture
      )}
    </div>
  );
}
