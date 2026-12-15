"use client";

import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronRight, Eye, Maximize2 } from "lucide-react";
import { Countdown, Eyebrow, Heading, Label, PixelNumber } from "@/components/ui";
import { ProtectedImage } from "@/components/protect";
import { ApiError, imageSlots, questionImageUrl, submitAnswer } from "@/lib/client/api";
import type { MeRow, PublicStateRow, Slot } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { answersOpen, choiceName, questionNumber, roundLabel, useQuartersLeft } from "./game-helpers";
import { ImageLightbox } from "./ImageLightbox";
import { EASE_HOUSE, EASE_OUT, Screen, SPRING_TOUCH } from "./motion";

/** How long the pressed button holds before the calm "locked in" card takes over. */
const PRESS_HOLD_MS = 280;

type Pick = { qid: string; choice: Slot };

/**
 * The running question. Players get one tap: it locks optimistically (the server keeps the first
 * answer anyway), holds the press for a beat, then settles into "Locked in". Round 4 for someone
 * who didn't qualify is `spectator`: same clock and prompt, no buttons at all.
 */
export function QuestionScreen({
  code,
  state,
  me,
  token,
  now,
  watermark,
  spectator,
  onAnswered,
}: {
  code: string;
  state: PublicStateRow;
  me: MeRow | null;
  token: string;
  now: () => number;
  watermark: string;
  spectator: boolean;
  /** The server accepted (or already had) this phone's answer for `qid`. */
  onAnswered?: (qid: string, choice: Slot) => void;
}) {
  const reduce = useReducedMotion();
  const qid = state.active_question_id ?? "";
  const quarters = useQuartersLeft(state.question_ends_at, now);
  const open = answersOpen(state, quarters);

  const [pick, setPick] = useState<Pick | null>(null);
  const [settledQid, setSettledQid] = useState<string | null>(null);
  const [error, setError] = useState<{ qid: string; message: string } | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  // The question an answer is already on its way for. A ref, not state, so two taps inside one
  // frame (before React re-renders the buttons as disabled) still send only one request.
  const sending = useRef<string | null>(null);

  const serverChoice = me && me.answer_question_id === qid ? me.answer_choice : null;
  const localChoice = pick?.qid === qid ? pick.choice : null;
  const myChoice = serverChoice ?? localChoice;
  // A choice the server already holds (e.g. after a reload) shows the locked card straight away.
  const showLocked = Boolean(myChoice) && (serverChoice !== null || settledQid === qid);

  const answer = useCallback(
    (choice: Slot) => {
      if (!qid || myChoice || !open || spectator || sending.current === qid) return;
      sending.current = qid;
      setPick({ qid, choice });
      setError(null);
      setZoom(null);
      navigator.vibrate?.(12);
      window.setTimeout(() => setSettledQid(qid), reduce ? 0 : PRESS_HOLD_MS);
      submitAnswer(code, token, choice)
        .then((res) => {
          setPick({ qid, choice: res.choice });
          onAnswered?.(qid, res.choice);
        })
        .catch((err: unknown) => {
          sending.current = null;
          setPick(null);
          setSettledQid(null);
          const message =
            err instanceof ApiError
              ? err.code === "ANSWER_CLOSED"
                ? "Time's up, that one didn't count."
                : err.code === "NOT_FINALIST"
                  ? "Only finalists answer in the finale."
                  : err.message
              : "Couldn't send that. Tap again.";
          setError({ qid, message });
        });
    },
    [qid, myChoice, open, spectator, reduce, code, token, onAnswered],
  );

  const label = roundLabel(state.current_round);
  const { n, total } = questionNumber(state);
  const endsMs = state.question_ends_at ? new Date(state.question_ends_at).getTime() : 0;
  const totalMs = state.question_duration_sec * 1000;
  // Re-anchors the ring a few times a second; it glides on its own in between.
  const remainingMs = quarters === null ? totalMs : Math.max(0, endsMs - now());

  const binary = state.active_type === "binary";
  const mirror = state.public_settings?.mirrorImagesToPlayers ?? false;
  const slots = imageSlots(state);
  const srcFor = (slot: string) => questionImageUrl(code, state, slot);
  const errorMsg = error?.qid === qid ? error.message : null;

  return (
    <Screen className="flex flex-1 flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2.5 pt-1">
          <Eyebrow dot>
            {label.kicker} · {label.ask}
          </Eyebrow>
          <p className="text-[0.875rem] font-light text-ink/65">
            Question <span className="font-pixel text-ink">{n}</span> of <span className="font-pixel text-ink">{total}</span>
            {state.current_round === 4 && !spectator && <span> · speed counts</span>}
          </p>
        </div>
        <Countdown remainingMs={remainingMs} totalMs={totalMs} running={!state.timer_expired && quarters !== null} size={72} />
      </div>

      <Heading as="h1" size="md" className="text-[1.625rem] leading-[1.12]">
        {state.active_prompt ?? (binary ? "AI or human?" : "Which one is the AI?")}
      </Heading>

      {!mirror && !spectator && (
        <p className="-mt-2 text-[0.9375rem] font-light text-ink/65">
          {binary ? "The picture is on the big screen." : "The pictures are on the big screen. Tap the letter."}
        </p>
      )}

      {spectator && (
        <p className="flex items-center gap-2.5 rounded-tile bg-pink-50 px-4 py-3 text-[0.9375rem] leading-snug text-ink">
          <Eye aria-hidden className="size-[18px] shrink-0 text-pink-deep" strokeWidth={2} />
          You&apos;re watching this one. The finalists are answering now.
        </p>
      )}

      {/* Images, when the host mirrors them to phones (or for spectators to follow along). */}
      {mirror && slots.length > 0 && (binary || spectator || showLocked) && (
        <div className={cn("grid gap-2.5", slots.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
          {slots.map((slot) => (
            <ZoomTile
              key={`${qid}:${slot}`}
              src={srcFor(slot)}
              slot={slot}
              showLetter={!binary}
              watermark={watermark}
              wide={slots.length === 1}
              tall={slots.length === 2}
              onZoom={() => setZoom(slot)}
              dim={!binary && Boolean(myChoice) && myChoice !== slot}
            />
          ))}
        </div>
      )}

      <div className="flex flex-1 flex-col justify-end">
        <AnimatePresence mode="wait" initial={false}>
          {spectator ? (
            <AnsweredMeter key="spectator" state={state} what="finalists" />
          ) : showLocked && myChoice ? (
            <LockedCard key="locked" choice={myChoice} state={state} compact={mirror && slots.length > 0} />
          ) : !open && !myChoice ? (
            <TimeUpCard key="timeup" />
          ) : (
            <motion.div
              key="answer"
              exit={{ opacity: 0, y: reduce ? 0 : 8, transition: { duration: 0.16, ease: EASE_OUT } }}
              className="flex flex-1 flex-col justify-end gap-3"
            >
              {errorMsg && (
                <p role="alert" className="rounded-tile bg-pink-50 px-4 py-3 text-[0.9375rem] font-medium text-pink-deep">
                  {errorMsg}
                </p>
              )}
              {binary ? (
                <BinaryButtons picked={myChoice} disabled={!open} onPick={answer} compact={mirror} />
              ) : mirror ? (
                <PickImageGrid
                  slots={slots}
                  picked={myChoice}
                  disabled={!open}
                  onPick={answer}
                  srcFor={srcFor}
                  watermark={watermark}
                  onZoom={setZoom}
                  qid={qid}
                />
              ) : (
                <LetterButtons slots={slots} picked={myChoice} disabled={!open} onPick={answer} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <ImageLightbox
        open={zoom !== null}
        src={zoom ? srcFor(zoom) : null}
        slot={zoom}
        watermark={watermark}
        onClose={() => setZoom(null)}
        onPick={!binary && !spectator && !myChoice ? () => zoom && answer(zoom as Slot) : undefined}
        canPick={open}
      />
    </Screen>
  );
}

// ---------------------------------------------------------------------------------------------
// Answer buttons
// ---------------------------------------------------------------------------------------------

/** Shared press feel: CSS scale on press, then the picked one springs a touch deeper and holds. */
function pressClasses(state: "idle" | "picked" | "other", disabled: boolean) {
  return cn(
    "relative touch-manipulation select-none text-left",
    "transition-[transform,opacity] duration-200 ease-out",
    !disabled && "active:scale-[0.97] motion-reduce:active:scale-100",
    state === "other" && "opacity-30",
    disabled && state === "idle" && "opacity-45",
  );
}

function BinaryButtons({
  picked,
  disabled,
  onPick,
  compact,
}: {
  picked: Slot | null;
  disabled: boolean;
  onPick: (c: Slot) => void;
  compact: boolean;
}) {
  const options: { choice: Slot; title: string; sub: string; tone: string }[] = [
    { choice: "HUMAN", title: "Human", sub: "A person made it", tone: "bg-ink text-white" },
    { choice: "AI", title: "AI", sub: "A machine made it", tone: "bg-blue text-white" },
  ];
  return (
    <div className={cn("grid gap-3", compact ? "grid-cols-2" : "max-h-[30rem] min-h-[20rem] flex-1 auto-rows-fr grid-cols-1")}>
      {options.map((o) => {
        const st = picked === null ? "idle" : picked === o.choice ? "picked" : "other";
        return (
          <motion.button
            key={o.choice}
            type="button"
            disabled={disabled || picked !== null}
            onClick={() => onPick(o.choice)}
            animate={st === "picked" ? { scale: [0.95, 1] } : { scale: 1 }}
            transition={SPRING_TOUCH}
            className={cn(
              pressClasses(st, disabled),
              "flex flex-col justify-between rounded-panel p-5",
              compact ? "min-h-32" : "min-h-[9.5rem] h-full",
              o.tone,
            )}
          >
            <span className="flex items-start justify-between gap-3">
              <span className={cn("font-light leading-none tracking-[-0.045em]", compact ? "text-[2.25rem]" : "text-[3.25rem]")}>
                {o.title}
              </span>
              {st === "picked" && <PickedDisc />}
            </span>
            {!compact && <span className="text-[0.9375rem] font-light text-white/75">{o.sub}</span>}
          </motion.button>
        );
      })}
    </div>
  );
}

function LetterButtons({
  slots,
  picked,
  disabled,
  onPick,
}: {
  slots: Slot[];
  picked: Slot | null;
  disabled: boolean;
  onPick: (c: Slot) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {slots.map((slot) => {
        const st = picked === null ? "idle" : picked === slot ? "picked" : "other";
        return (
          <motion.button
            key={slot}
            type="button"
            aria-label={`${slot} is the AI`}
            disabled={disabled || picked !== null}
            onClick={() => onPick(slot)}
            animate={st === "picked" ? { scale: [0.95, 1] } : { scale: 1 }}
            transition={SPRING_TOUCH}
            className={cn(
              pressClasses(st, disabled),
              "grid place-items-center rounded-panel",
              slots.length > 2 ? "aspect-[1/0.82]" : "aspect-[1/1.25]",
              st === "picked" ? "bg-blue text-white" : "bg-paper-dim text-ink ring-1 ring-inset ring-line",
            )}
          >
            <span className="font-pixel text-[clamp(4rem,22vw,6rem)] leading-none">{slot}</span>
            {st === "picked" && (
              <span className="absolute right-3 top-3">
                <PickedDisc />
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

function PickImageGrid({
  slots,
  picked,
  disabled,
  onPick,
  srcFor,
  watermark,
  onZoom,
  qid,
}: {
  slots: Slot[];
  picked: Slot | null;
  disabled: boolean;
  onPick: (c: Slot) => void;
  srcFor: (slot: string) => string | null;
  watermark: string;
  onZoom: (slot: string) => void;
  qid: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
      {slots.map((slot) => {
        const st = picked === null ? "idle" : picked === slot ? "picked" : "other";
        return (
          <div key={`${qid}:${slot}`} className={cn("flex flex-col gap-2 transition-opacity duration-200", st === "other" && "opacity-30")}>
            <ZoomTile
              src={srcFor(slot)}
              slot={slot}
              showLetter
              watermark={watermark}
              onZoom={() => onZoom(slot)}
              tall={slots.length <= 2}
            />
            <motion.button
              type="button"
              disabled={disabled || picked !== null}
              onClick={() => onPick(slot)}
              animate={st === "picked" ? { scale: [0.95, 1] } : { scale: 1 }}
              transition={SPRING_TOUCH}
              className={cn(
                pressClasses(st === "other" ? "idle" : st, disabled),
                "flex min-h-12 items-center justify-between rounded-full pl-5 pr-1.5 text-[0.9375rem] font-semibold",
                st === "picked" ? "bg-blue text-white" : "bg-ink text-white",
              )}
            >
              <span>
                <span className="font-pixel">{slot}</span> is the AI
              </span>
              <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white text-ink">
                {st === "picked" ? <Check className="size-[18px]" strokeWidth={2.6} /> : <ChevronRight className="size-[18px]" strokeWidth={2.4} />}
              </span>
            </motion.button>
          </div>
        );
      })}
    </div>
  );
}

function PickedDisc() {
  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING_TOUCH}
      className="grid size-10 place-items-center rounded-full bg-white text-ink"
    >
      <Check aria-hidden className="size-5" strokeWidth={2.6} />
    </motion.span>
  );
}

/** A mirrored picture with its letter and a corner hint that it opens bigger. */
function ZoomTile({
  src,
  slot,
  showLetter,
  watermark,
  onZoom,
  wide = false,
  tall = false,
  dim = false,
}: {
  src: string | null;
  slot: string;
  showLetter: boolean;
  watermark: string;
  onZoom: () => void;
  wide?: boolean;
  /** Portrait tiles when only two pictures share the row. */
  tall?: boolean;
  dim?: boolean;
}) {
  if (!src) return null;
  return (
    <button
      type="button"
      onClick={onZoom}
      aria-label={showLetter ? `Open picture ${slot} bigger` : "Open the picture bigger"}
      className={cn(
        "group relative block w-full touch-manipulation overflow-hidden rounded-tile transition-[transform,opacity] duration-200 ease-out active:scale-[0.98]",
        wide ? "aspect-[4/3] max-h-[34vh]" : tall ? "aspect-[3/4]" : "aspect-square",
        dim && "opacity-30",
      )}
    >
      <ProtectedImage src={src} alt={showLetter ? `Picture ${slot}` : "The picture"} watermark={watermark} className="absolute inset-0" />
      {showLetter && (
        <span className="absolute left-2 top-2 grid size-8 place-items-center rounded-full bg-white font-pixel text-[0.9375rem] text-ink">
          {slot}
        </span>
      )}
      <span className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-ink/70 text-white">
        <Maximize2 aria-hidden className="size-4" strokeWidth={2.2} />
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// After the tap
// ---------------------------------------------------------------------------------------------

function AnsweredMeter({ state, what = "players", dark = false }: { state: PublicStateRow; what?: string; dark?: boolean }) {
  const reduce = useReducedMotion();
  const total = Math.max(state.eligible_count, 1);
  const frac = Math.min(1, state.answered_count / total);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      className="flex flex-col gap-2.5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <Label ground={dark ? "dark" : "light"}>Answered</Label>
        <span className="text-[0.9375rem] font-light text-current/70">
          <PixelNumber value={state.answered_count} countUp size="sm" /> of {state.eligible_count} {what}
        </span>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-current/15">
        <motion.div
          className="h-full origin-left rounded-full bg-current"
          initial={false}
          animate={{ scaleX: frac }}
          transition={reduce ? { duration: 0 } : { duration: 0.6, ease: EASE_HOUSE }}
        />
      </div>
    </motion.div>
  );
}

function LockedCard({ choice, state, compact }: { choice: Slot; state: PublicStateRow; compact: boolean }) {
  const reduce = useReducedMotion();
  const word = choice === "AI" || choice === "HUMAN";
  const what = state.current_round === 4 ? "finalists" : "players";
  const big = (
    <motion.span
      aria-label={`Your answer: ${choiceName(choice)}`}
      initial={{ opacity: 0, y: reduce ? 0 : 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE_HOUSE, delay: 0.08 }}
      className={cn(
        "shrink-0 leading-none",
        word
          ? cn("font-light tracking-[-0.05em]", compact ? "text-[3rem]" : "text-[5.5rem]")
          : cn("font-pixel", compact ? "text-[4rem]" : "text-[7rem]"),
      )}
    >
      {choiceName(choice)}
    </motion.span>
  );
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, ease: EASE_HOUSE } }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      className={cn(
        "flex flex-col justify-between rounded-panel bg-ink text-white",
        compact ? "gap-5 p-5" : "max-h-[30rem] min-h-[11rem] flex-1 gap-6 p-6",
      )}
    >
      <div className={cn("flex gap-4", compact ? "items-end justify-between" : "flex-col")}>
        <div className="flex flex-col gap-3">
          <Eyebrow ground="dark" dot>
            Locked in
          </Eyebrow>
          <p className="text-[1.0625rem] font-light leading-snug text-white/70">Nice. Hang tight for the reveal.</p>
        </div>
        {compact && big}
      </div>
      {!compact && big}
      <AnsweredMeter state={state} what={what} dark />
    </motion.div>
  );
}

function TimeUpCard() {
  const reduce = useReducedMotion();
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, ease: EASE_HOUSE } }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      className="flex max-h-[30rem] min-h-[11rem] flex-1 flex-col justify-end gap-2 rounded-panel bg-paper-dim p-6"
    >
      <p className="text-[3rem] font-light leading-none tracking-[-0.045em]">Time&apos;s up</p>
      <p className="text-[1rem] font-light leading-snug text-ink/70">No answer this time. The reveal is coming.</p>
    </motion.div>
  );
}
