"use client";

import { motion, useReducedMotion } from "motion/react";
import { Chip, Eyebrow, Heading, Label, PixelNumber } from "@/components/ui";
import { ProtectedImage } from "@/components/protect";
import { questionImageUrl } from "@/lib/client/api";
import type { MeRow, PublicStateRow } from "@/lib/game/types";
import { isAiSlot, picksOf } from "@/lib/game/rules";
import { cn } from "@/lib/cn";
import { choiceName, questionNumber, roundLabel } from "./game-helpers";
import { EASE_HOUSE, Rise, Screen } from "./motion";
import { useHaptic } from "./useCelebrate";

type Outcome = "right" | "wrong" | "missed" | "watching" | "checking";

/**
 * Right or wrong, from data that is already public when the reveal lands: your choice against the
 * revealed answer key (binary rounds compare "AI"/"HUMAN"; picture rounds compare the sorted set of
 * slots marked AI, "" meaning none). Only an exact match is "right"; a partly right set is "wrong"
 * here and its (positive) points tell the rest. `""` is a real answer: only `null` means none. The
 * `me` row scores a moment later, so it only decides when there is no reveal to compare with.
 */
export function revealOutcome({
  spectator,
  choice,
  correct,
  serverIsCorrect,
}: {
  spectator: boolean;
  choice: string | null;
  correct: string | null;
  serverIsCorrect: boolean | null;
}): Outcome {
  if (spectator) return "watching";
  if (choice === null) return "missed";
  if (correct !== null) return choice === correct ? "right" : "wrong";
  if (serverIsCorrect === null) return "checking";
  return serverIsCorrect ? "right" : "wrong";
}

/** The answer, how you did, how the room voted, and why. */
export function RevealScreen({
  code,
  state,
  me,
  localPick,
  spectator,
  watermark,
}: {
  code: string;
  state: PublicStateRow;
  me: MeRow | null;
  /** The answer this phone sent and the server accepted, in case the `me` row hasn't caught up. */
  localPick?: { qid: string; choice: string } | null;
  spectator: boolean;
  watermark: string;
}) {
  const reveal = state.reveal;
  const qid = state.active_question_id;
  const mine = me && me.answer_question_id === qid ? me : null;
  const choice = mine?.answer_choice ?? (localPick && localPick.qid === qid ? localPick.choice : null);
  const correct = reveal?.correctSlot ?? null;
  const outcome = revealOutcome({ spectator, choice, correct, serverIsCorrect: mine?.answer_is_correct ?? null });
  // Points land with the scored `me` row, a beat after the reveal: null until then.
  const points = mine?.answer_points ?? null;
  // One buzz per run of a question (a replay gets a new start time), however often this remounts.
  const runKey = `${qid}:${state.question_started_at ? new Date(state.question_started_at).getTime() : 0}`;
  useHaptic(outcome === "right", `right:${state.id}:${runKey}`);
  const label = roundLabel(state.current_round);
  const { n, total } = questionNumber(state);
  const binary = state.active_type === "binary";
  const mirror = state.public_settings?.mirrorImagesToPlayers ?? false;
  // The picture to show with the answer: the (first) AI one for pick rounds, the only one for binary.
  const aiSlots = binary ? [] : picksOf(correct);
  const pictureSlot = binary ? "A" : (aiSlots[0] ?? null);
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
        <ResultCard outcome={outcome} points={points} streak={points === null ? 0 : (me?.streak ?? 0)} yourChoice={choice} />
      </Rise>

      <Rise i={1} className="flex items-center gap-4 rounded-panel bg-paper-dim p-5">
        {picture && (
          <div className="relative size-24 shrink-0 overflow-hidden rounded-tile">
            <ProtectedImage src={picture} alt={binary ? "The picture" : `Picture ${pictureSlot}`} watermark={watermark} className="absolute inset-0" />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <Label>The answer</Label>
          {correct !== null ? (
            binary ? (
              <p className="text-[1.75rem] font-light leading-tight tracking-[-0.035em]">
                {correct === "AI" ? "Made by AI" : "Made by a human"}
              </p>
            ) : aiSlots.length === 0 ? (
              <p className="text-[1.75rem] font-light leading-tight tracking-[-0.035em]">None of them was AI</p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-pixel text-[3rem] leading-none text-blue">{choiceName(aiSlots.join(""))}</span>
                <span className="text-[1.0625rem] font-light text-ink/75">{aiSlots.length === 1 ? "was the AI" : "were AI"}</span>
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
            title={
              binary
                ? state.current_round === 4
                  ? "How the finalists voted"
                  : "How the room voted"
                : "How many flagged each picture"
            }
            binary={binary}
            options={state.active_options.map((o) => o.slot)}
            counts={reveal.voteCounts}
            answers={reveal.answers ?? null}
            correct={correct}
            mine={choice}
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

function ResultCard({
  outcome,
  points,
  streak,
  yourChoice,
}: {
  outcome: Outcome;
  /** null while the server is still scoring. */
  points: number | null;
  streak: number;
  yourChoice: string | null;
}) {
  if (outcome === "checking") {
    return (
      <div role="status" className="flex flex-col gap-3 rounded-panel bg-paper-dim p-6">
        <Heading as="h1" size="lg">
          Checking your answer
        </Heading>
        <p className="text-[1rem] font-light text-ink/70">
          You said <span className="font-medium text-ink">{yourChoice !== null ? choiceName(yourChoice) : "—"}</span>. The answer is on its way.
        </p>
      </div>
    );
  }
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
        <PointsLine points={points} />
      </div>
    );
  }
  if (outcome === "wrong") {
    const partly = points !== null && points > 0;
    return (
      <div className="flex flex-col gap-3 rounded-panel bg-ink p-6 text-white">
        {partly ? (
          <Heading as="h1" size="lg" script="Nearly" ground="dark">
            Nearly
          </Heading>
        ) : (
          <Heading as="h1" size="lg" script="you" ground="dark">
            It fooled you
          </Heading>
        )}
        <p className="text-[1rem] font-light text-white/75" aria-live="polite">
          You said <span className="font-medium text-white">{yourChoice !== null ? choiceName(yourChoice) : "—"}</span>.{" "}
          {points === null ? (
            "Adding up your points…"
          ) : points > 0 ? (
            <>
              Partly right: <span className="font-pixel font-medium text-white">+{points}</span> points.
            </>
          ) : points < 0 ? (
            <>
              <span className="font-pixel font-medium text-white">−{Math.abs(points)}</span> points, the next one&apos;s yours.
            </>
          ) : (
            <>No points this time, the next one&apos;s yours.</>
          )}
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

/**
 * "+ 120 points". While the server is still scoring, a quiet pulse of three dots holds the place;
 * the number then counts up from 0 (it's mounted at 0, hidden, so the tween has a start).
 */
function PointsLine({ points }: { points: number | null }) {
  const scoring = points === null;
  return (
    <p className="flex items-baseline gap-2" aria-live="polite">
      <span aria-hidden className="font-pixel text-[2.5rem] leading-none text-white/70">
        +
      </span>
      <span className="relative inline-flex">
        <PixelNumber
          value={points ?? 0}
          countUp
          size="xl"
          aria-hidden={scoring}
          className={cn("text-[4.5rem] transition-opacity duration-300 ease-out", scoring && "opacity-0")}
        />
        {scoring && (
          <span aria-hidden className="absolute inset-y-0 left-0 flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-2.5 rounded-[2px] bg-white/55 motion-safe:animate-pulse"
                style={{ animationDelay: `${i * 160}ms` }}
              />
            ))}
          </span>
        )}
      </span>
      <span className="text-[1rem] font-light text-white/90">{scoring ? <span className="sr-only">Adding up your </span> : null}points</span>
    </p>
  );
}

/**
 * How the room voted: one bar per option, the right one(s) in blue, yours marked. Binary: each
 * answer is one vote, so bars split the total. Picture rounds: a player can flag any number of
 * pictures, so each bar is the share of answers that flagged that picture.
 */
function Votes({
  title,
  binary,
  options,
  counts,
  answers,
  correct,
  mine,
}: {
  title: string;
  binary: boolean;
  options: string[];
  counts: Record<string, number>;
  /** Number of answers (picture rounds), when the server sends it. */
  answers: number | null;
  correct: string | null;
  mine: string | null;
}) {
  const reduce = useReducedMotion();
  const sum = options.reduce((acc, o) => acc + (counts[o] ?? 0), 0);
  // Picture rounds without an answer count: scale against the busiest picture.
  const total = binary ? sum : (answers ?? null);
  const denom = binary ? sum : Math.max(1, answers ?? Math.max(0, ...options.map((o) => counts[o] ?? 0)));
  const myPicks = binary ? [] : (picksOf(mine) as string[]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <Label as="h2">{title}</Label>
        {total !== null && (
          <span className="text-[0.8125rem] font-light text-ink/60">
            <span className="font-pixel text-ink">{total}</span> {total === 1 ? "answer" : "answers"}
          </span>
        )}
      </div>
      <ul className="flex flex-col gap-2.5">
        {options.map((o, i) => {
          const v = counts[o] ?? 0;
          const frac = denom ? Math.min(1, v / denom) : 0;
          const isRight = binary ? o === correct : isAiSlot(correct, o);
          const yours = binary ? mine === o : myPicks.includes(o);
          return (
            <li key={o} className="grid grid-cols-[4.25rem_1fr_2.25rem] items-center gap-3">
              <span className={cn("truncate text-[0.9375rem]", isRight ? "font-semibold" : "font-light text-ink/70")}>
                {o === "AI" || o === "HUMAN" ? choiceName(o) : <span className="font-pixel">{o}</span>}
                {yours && <span className="sr-only"> (yours)</span>}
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
                {yours && <span aria-hidden className="size-1.5 rounded-full bg-pink" />}
                {v}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
