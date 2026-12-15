"use client";

import { motion, useReducedMotion } from "motion/react";
import { Chip, Eyebrow, Heading, Label, PixelNumber } from "@/components/ui";
import { ProtectedImage } from "@/components/protect";
import { questionImageUrl } from "@/lib/client/api";
import type { MeRow, PublicStateRow, Slot } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { choiceName, questionNumber, roundLabel } from "./game-helpers";
import { EASE_HOUSE, Rise, Screen } from "./motion";

type Outcome = "right" | "wrong" | "missed" | "watching";

/** The answer, how you did, how the room voted, and why. */
export function RevealScreen({
  code,
  state,
  me,
  spectator,
  watermark,
}: {
  code: string;
  state: PublicStateRow;
  me: MeRow | null;
  spectator: boolean;
  watermark: string;
}) {
  const reveal = state.reveal;
  const qid = state.active_question_id;
  const mine = me && me.answer_question_id === qid ? me : null;
  const outcome: Outcome = spectator
    ? "watching"
    : !mine?.answer_choice
      ? "missed"
      : mine.answer_is_correct
        ? "right"
        : "wrong";
  const label = roundLabel(state.current_round);
  const { n, total } = questionNumber(state);
  const binary = state.active_type === "binary";
  const correct = reveal?.correctSlot ?? null;
  const mirror = state.public_settings?.mirrorImagesToPlayers ?? false;
  // The picture to show with the answer: the AI one for pick rounds, the only one for binary.
  const pictureSlot = binary ? "A" : correct;
  const picture = mirror && pictureSlot ? questionImageUrl(code, state, pictureSlot) : null;

  return (
    <Screen className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3 pt-1">
        <Eyebrow dot>
          {label.kicker} · Reveal
        </Eyebrow>
        <span className="text-[0.875rem] font-light text-ink/65">
          <span className="font-pixel text-ink">{n}</span> of <span className="font-pixel text-ink">{total}</span>
        </span>
      </div>

      <Rise>
        <ResultCard outcome={outcome} points={mine?.answer_points ?? 0} streak={me?.streak ?? 0} yourChoice={mine?.answer_choice ?? null} />
      </Rise>

      <Rise i={1} className="flex items-center gap-4 rounded-panel bg-paper-dim p-5">
        {picture && (
          <div className="relative size-24 shrink-0 overflow-hidden rounded-tile">
            <ProtectedImage src={picture} alt={binary ? "The picture" : `Picture ${correct}`} watermark={watermark} className="absolute inset-0" />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <Label>The answer</Label>
          {correct ? (
            binary ? (
              <p className="text-[1.75rem] font-light leading-tight tracking-[-0.035em]">
                {correct === "AI" ? "Made by AI" : "Made by a human"}
              </p>
            ) : (
              <p className="flex items-baseline gap-3">
                <span className="font-pixel text-[3rem] leading-none text-blue">{correct}</span>
                <span className="text-[1.0625rem] font-light text-ink/75">was the AI</span>
              </p>
            )
          ) : (
            <p className="text-[1.0625rem] font-light">Coming up on the big screen.</p>
          )}
        </div>
      </Rise>

      {reveal && (
        <Rise i={2}>
          <Votes
            title={state.current_round === 4 ? "How the finalists voted" : "How the room voted"}
            options={state.active_options.map((o) => o.slot)}
            counts={reveal.voteCounts}
            correct={correct}
            mine={mine?.answer_choice ?? null}
          />
        </Rise>
      )}

      {reveal?.explanation && (
        <Rise i={3} className="border-t border-line pt-4">
          <Label as="h2">Why</Label>
          <p className="mt-2 text-[1rem] font-light leading-relaxed text-ink/80">{reveal.explanation}</p>
        </Rise>
      )}
    </Screen>
  );
}

function ResultCard({ outcome, points, streak, yourChoice }: { outcome: Outcome; points: number; streak: number; yourChoice: Slot | null }) {
  if (outcome === "watching") {
    return (
      <div className="rounded-panel bg-pink p-6 text-ink">
        <Heading as="h1" size="lg" script="did" ground="pink">
          Here&apos;s how the finalists did
        </Heading>
      </div>
    );
  }
  if (outcome === "right") {
    return (
      <div className="flex flex-col gap-5 rounded-panel bg-blue p-6 text-white">
        <div className="flex items-start justify-between gap-3">
          <Heading as="h1" size="lg" script="eyes" ground="blue">
            Sharp eyes
          </Heading>
          {streak >= 2 && (
            <Chip tone="white" size="sm" className="mt-1.5">
              {streak} in a row
            </Chip>
          )}
        </div>
        <p className="flex items-baseline gap-2" aria-label={`${points} points`}>
          <span aria-hidden className="font-pixel text-[2.5rem] leading-none text-white/70">+</span>
          <PixelNumber value={points} countUp size="xl" className="text-[4.5rem]" />
          <span className="text-[1rem] font-light text-white/80">points</span>
        </p>
      </div>
    );
  }
  if (outcome === "wrong") {
    return (
      <div className="flex flex-col gap-3 rounded-panel bg-ink p-6 text-white">
        <Heading as="h1" size="lg" script="you" ground="dark">
          It fooled you
        </Heading>
        <p className="text-[1rem] font-light text-white/75">
          You said <span className="font-medium text-white">{yourChoice ? choiceName(yourChoice) : "—"}</span>. No points this time, the next one&apos;s yours.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-panel bg-paper-dim p-6">
      <Heading as="h1" size="lg" script="one">
        Missed this one
      </Heading>
      <p className="text-[1rem] font-light text-ink/70">No answer in time. Be quick on the next.</p>
    </div>
  );
}

/** How the room voted: one bar per option, the right one in blue, yours marked. */
function Votes({
  title,
  options,
  counts,
  correct,
  mine,
}: {
  title: string;
  options: Slot[];
  counts: Record<string, number>;
  correct: Slot | null;
  mine: Slot | null;
}) {
  const reduce = useReducedMotion();
  const total = options.reduce((sum, o) => sum + (counts[o] ?? 0), 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <Label as="h2">{title}</Label>
        <span className="text-[0.8125rem] font-light text-ink/60">
          <span className="font-pixel text-ink">{total}</span> {total === 1 ? "answer" : "answers"}
        </span>
      </div>
      <ul className="flex flex-col gap-2.5">
        {options.map((o, i) => {
          const v = counts[o] ?? 0;
          const frac = total ? v / total : 0;
          const isRight = o === correct;
          return (
            <li key={o} className="grid grid-cols-[4.25rem_1fr_2.25rem] items-center gap-3">
              <span className={cn("truncate text-[0.9375rem]", isRight ? "font-semibold" : "font-light text-ink/70")}>
                {o === "AI" || o === "HUMAN" ? choiceName(o) : <span className="font-pixel">{o}</span>}
                {mine === o && <span className="sr-only"> (yours)</span>}
              </span>
              <span className="relative h-3 overflow-hidden rounded-full bg-paper-dim">
                <motion.span
                  className={cn("absolute inset-y-0 left-0 w-full origin-left rounded-full", isRight ? "bg-blue" : "bg-ink/25")}
                  initial={{ scaleX: reduce ? frac : 0 }}
                  animate={{ scaleX: frac }}
                  transition={{ duration: 0.8, ease: EASE_HOUSE, delay: reduce ? 0 : 0.3 + i * 0.06 }}
                />
              </span>
              <span className="flex items-center justify-end gap-1 font-pixel text-[0.9375rem] tabular-nums">
                {mine === o && <span aria-hidden className="size-1.5 rounded-full bg-pink" />}
                {v}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
