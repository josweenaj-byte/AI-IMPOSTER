"use client";

import { Check, Eye, FastForward, ListOrdered, Square } from "lucide-react";
import { Countdown, Eyebrow, PixelNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminImageUrl, imageSlots, questionImageUrl } from "@/lib/client/api";
import { isAiSlot, picksOf } from "@/lib/game/rules";
import type { AdminGameRow, AdminQuestionRow, RankedRow, Slot, VoteRow } from "@/lib/game/types";
import { Kbd, ToolButton } from "./controls";
import { asRound, plural, ROUND_META, SLOT_LABEL } from "./format";

export type LiveCommand = {
  label: string;
  enabled: boolean;
  /** Why it's off, for the title tooltip. */
  reason?: string;
  run: () => void;
  pending: boolean;
};

/**
 * "On stage": what the projector and phones show right now, on the one ink panel of the page.
 * During a question: prompt, countdown, answered x / eligible, the live vote split with the correct
 * slot marked (admin only) and the three shortcut actions. Other phases say what is up and what
 * comes next.
 */
export function NowPanel({
  game,
  votes,
  leaderboard,
  questions,
  online,
  remainingMs,
  nextInMs,
  commands,
  stopAuto,
}: {
  game: AdminGameRow;
  votes: VoteRow[];
  leaderboard: RankedRow[];
  questions: AdminQuestionRow[];
  online: number;
  remainingMs: number;
  nextInMs: number | null;
  commands: { reveal: LiveCommand; next: LiveCommand; leaderboard: LiveCommand };
  stopAuto: { visible: boolean; run: () => void; pending: boolean };
}) {
  const round = asRound(game.current_round);
  const inQuestion = game.phase === "QUESTION" || game.phase === "REVEAL";
  const roundQs = questions.filter((q) => q.round === round);
  const activeIndex = roundQs.findIndex((q) => q.id === game.active_question_id);
  const total = game.progress?.totals?.[String(round)] ?? roundQs.length;
  const active = activeIndex >= 0 ? roundQs[activeIndex] : questions.find((q) => q.id === game.active_question_id);

  return (
    <section aria-labelledby="now-title" className="relative overflow-hidden rounded-[28px] bg-ink p-6 text-white shadow-[0_24px_48px_-28px_rgb(10_10_10/0.6)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <Eyebrow ground="dark" dot id="now-title">
              On stage
            </Eyebrow>
            {inQuestion && (
              <span className="text-[0.875rem] font-light text-white/70">
                Round {round} · {ROUND_META[round].name} · Question{" "}
                <span className="font-pixel text-white">
                  {activeIndex >= 0 ? activeIndex + 1 : "?"}/{total}
                </span>
              </span>
            )}
            {stopAuto.visible && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 py-1 pl-3 pr-1 text-[0.75rem] font-medium">
                Auto-run on
                <button
                  type="button"
                  onClick={stopAuto.run}
                  disabled={stopAuto.pending}
                  className="ml-1 inline-flex h-6 items-center gap-1 rounded-full bg-white px-2.5 text-[0.75rem] font-semibold text-ink transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50 motion-reduce:active:scale-100"
                >
                  <Square aria-hidden className="size-3 fill-current" />
                  Stop
                </button>
              </span>
            )}
          </div>
          <PhaseLine game={game} leaderboard={leaderboard} prompt={active?.prompt ?? game.active_prompt} />
        </div>

        {game.phase === "QUESTION" && (
          <div className="flex flex-col items-center gap-2">
            <Countdown
              remainingMs={game.timer_expired ? 0 : remainingMs}
              totalMs={game.question_duration_sec * 1000}
              running={!game.timer_expired}
              size={112}
              ground="dark"
            />
            {game.timer_expired && <span className="text-[0.75rem] font-medium text-pink">Time&apos;s up</span>}
          </div>
        )}
        {game.phase === "REVEAL" && nextInMs !== null && (
          <div className="flex items-center gap-3 rounded-tile bg-white/10 py-2 pl-2 pr-4">
            <Countdown
              remainingMs={nextInMs}
              totalMs={Math.max(1000, game.settings.autoAdvanceDelaySec * 1000)}
              size={44}
              ground="dark"
              label="seconds to the next question"
            />
            <span className="text-[0.8125rem] font-light text-white/75">
              {game.auto_finish_phase === "FINALE_PODIUM"
                ? "Podium next"
                : game.auto_finish_phase === "LEADERBOARD"
                  ? "Leaderboard next"
                  : "Next question"}
            </span>
          </div>
        )}
      </div>

      {inQuestion && (
        <div className="mt-8 grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-white/55">Answered</p>
              <p className="mt-2 flex items-baseline gap-1.5">
                <PixelNumber value={game.answered_count} size="lg" countUp />
                <span className="font-pixel text-[1.25rem] text-white/50">/{game.eligible_count}</span>
              </p>
              <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full origin-left rounded-full bg-white transition-transform duration-500 ease-[var(--ease-house)] motion-reduce:transition-none"
                  style={{ transform: `scaleX(${game.eligible_count ? Math.min(1, game.answered_count / game.eligible_count) : 0})` }}
                />
              </div>
              <p className="mt-2 text-[0.8125rem] font-light text-white/55">{plural(online, "phone")} online</p>
            </div>
            {active && active.images.length > 0 && <ActiveThumbs game={game} question={active} />}
          </div>
          <VoteSplit game={game} votes={votes} />
        </div>
      )}

      {game.phase === "REVEAL" && game.reveal?.explanation && (
        <p className="mt-6 max-w-[60ch] border-t border-white/10 pt-5 text-[0.9375rem] font-light leading-relaxed text-white/75">
          <span className="font-medium text-white">Explanation on screen: </span>
          {game.reveal.explanation}
        </p>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-white/10 pt-6">
        <CommandButton cmd={commands.reveal} kbd="R" tone="blue" icon={<Eye aria-hidden />} />
        <CommandButton cmd={commands.next} kbd="N" tone="light" icon={<FastForward aria-hidden />} />
        <CommandButton cmd={commands.leaderboard} kbd="L" tone="light" icon={<ListOrdered aria-hidden />} />
        <p className="ml-auto hidden items-center gap-1.5 text-[0.75rem] font-light text-white/50 xl:flex">
          Keys <Kbd tone="dark">R</Kbd> reveal <Kbd tone="dark">N</Kbd> next <Kbd tone="dark">L</Kbd> leaderboard
        </p>
      </div>
    </section>
  );
}

function PhaseLine({ game, leaderboard, prompt }: { game: AdminGameRow; leaderboard: RankedRow[]; prompt: string | null }) {
  const finalists = leaderboard.filter((p) => p.qualified).length;
  let title: string;
  let note: string | null = null;
  switch (game.phase) {
    case "QUESTION":
    case "REVEAL":
      title = prompt ?? "Question";
      if (game.phase === "REVEAL") note = "Answer revealed. Scores are in.";
      else if (game.timer_expired) note = "Time's up. Reveal when you're ready.";
      break;
    case "LOBBY":
      title = game.player_count ? `${plural(game.player_count, "player")} in the lobby` : "Waiting for players";
      note = "Start a round below when the room is ready.";
      break;
    case "LEADERBOARD":
      title = "Leaderboard on screen";
      note = "Start the next round, or qualify the finalists after round 3.";
      break;
    case "QUALIFICATION":
      title = `${plural(finalists, "finalist")} qualified`;
      note = "Fine-tune finalists in the leaderboard, then start the finale.";
      break;
    case "FINALE_PODIUM":
      title = "Podium on screen";
      note = "That's the show. Reset the game to run it again.";
      break;
  }
  return (
    <div className="mt-4 max-w-[46ch]">
      <p className="text-balance text-[clamp(1.5rem,2.4vw,2.125rem)] font-light leading-[1.1] tracking-[-0.035em]">{title}</p>
      {note && <p className="mt-2 text-[0.9375rem] font-light text-white/65">{note}</p>}
    </div>
  );
}

/**
 * Live vote bars. The correct options are pink and tagged; only the host ever sees that before reveal.
 * Binary: the AI / HUMAN split. Pick: an answer is a set of slots ("AC", or "" for none), so each bar
 * is how many players flagged that picture, as a share of everyone who answered; several (or none)
 * of the pictures can be AI.
 */
function VoteSplit({ game, votes }: { game: AdminGameRow; votes: VoteRow[] }) {
  const pick = game.active_type === "pick_ai";
  const counts = new Map<string, number>();
  let answers = 0;
  for (const v of votes) {
    answers += v.votes;
    for (const k of pick ? picksOf(v.choice) : [v.choice]) counts.set(k, (counts.get(k) ?? 0) + v.votes);
  }
  if (game.phase === "REVEAL" && game.reveal) {
    counts.clear();
    for (const [k, v] of Object.entries(game.reveal.voteCounts)) counts.set(k, v);
    if (!pick) answers = [...counts.values()].reduce((a, b) => a + b, 0);
    else if (game.reveal.answers !== undefined) answers = game.reveal.answers;
  }
  const options: Slot[] = game.active_options.map((o) => o.slot);
  const correct = game.reveal?.correctSlot ?? game.active_correct_slot;
  const aiSlots = pick ? picksOf(correct) : [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-white/55">
          {pick ? "Flagged as AI" : "Votes"}
          {pick && correct !== null && (
            <span className="ml-2 normal-case tracking-normal text-white/80">
              · AI: <span className="font-pixel text-pink">{aiSlots.length ? aiSlots.join(", ") : "None"}</span>
            </span>
          )}
        </p>
        {game.phase === "QUESTION" && <p className="text-[0.75rem] font-light text-white/45">Correct answer visible to you only</p>}
      </div>
      <ul className="mt-3 flex flex-col gap-2.5">
        {options.map((slot) => {
          const n = counts.get(slot) ?? 0;
          const pct = answers ? Math.min(1, n / answers) : 0;
          const isCorrect = pick ? isAiSlot(correct, slot) : slot === correct;
          return (
            <li key={slot} className="grid grid-cols-[5.5rem_minmax(0,1fr)_4.5rem] items-center gap-3">
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid h-8 min-w-8 place-items-center rounded-lg px-2 font-pixel text-[0.9375rem]",
                    isCorrect ? "bg-pink text-ink" : "bg-white/10 text-white",
                  )}
                >
                  {SLOT_LABEL[slot] ?? slot}
                </span>
                {isCorrect && (
                  <>
                    <Check aria-hidden className="size-4 text-pink" strokeWidth={3} />
                    <span className="sr-only">(correct)</span>
                  </>
                )}
              </span>
              <span className="relative h-8 overflow-hidden rounded-lg bg-white/[0.06]">
                <span
                  className={cn(
                    "absolute inset-0 origin-left rounded-lg transition-transform duration-500 ease-[var(--ease-house)] motion-reduce:transition-none",
                    isCorrect ? "bg-pink" : "bg-white/35",
                  )}
                  style={{ transform: `scaleX(${pct})` }}
                />
              </span>
              <span className="text-right font-pixel text-[1rem] tabular-nums">
                {n}
                <span className="ml-1 text-[0.75rem] text-white/45">{Math.round(pct * 100)}%</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The running question's images in the order the room sees them. Pick rounds shuffle the slots on
 * every run, so the thumbnails come from the public slot URLs (A, B, C, D) and the correct slot is
 * read from the game row, never from the bank order.
 */
function ActiveThumbs({ game, question }: { game: AdminGameRow; question: AdminQuestionRow }) {
  const pick = question.type === "pick_ai";
  const slots = pick ? imageSlots(game) : [];
  return (
    <div>
      <p className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-white/55">On screen</p>
      <div className={cn("mt-2 gap-1.5", pick ? "grid grid-cols-4" : "flex flex-wrap")}>
        {pick
          ? slots.map((slot) => {
              const src = questionImageUrl(game.code, game, slot);
              const ai = isAiSlot(game.active_correct_slot, slot);
              return (
                <span key={slot} className="relative">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element -- slot image of the running question, already downscaled
                    <img
                      src={src}
                      alt={`Slot ${slot}${ai ? " (the AI image)" : ""}`}
                      width={56}
                      height={56}
                      className={cn("aspect-square w-full rounded-lg object-cover", ai && "ring-2 ring-pink")}
                    />
                  )}
                  <span
                    aria-hidden
                    className={cn(
                      "absolute bottom-1 left-1 grid size-4 place-items-center rounded-[4px] text-[0.625rem] font-semibold leading-none",
                      ai ? "bg-pink text-ink" : "bg-ink/80 text-white",
                    )}
                  >
                    {slot}
                  </span>
                </span>
              );
            })
          : question.images.map((img) => (
              // eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail behind the session cookie
              <img key={img.id} src={adminImageUrl(img.id)} alt="" width={56} height={56} className="size-14 rounded-lg object-cover" />
            ))}
        {!pick && (
          <span
            className={cn(
              "self-center rounded-full px-2.5 py-1 text-[0.75rem] font-semibold leading-none",
              question.correct_answer === "AI" ? "bg-pink text-ink" : "bg-white text-ink",
            )}
          >
            {question.correct_answer === "AI" ? "AI image" : "Human image"}
          </span>
        )}
      </div>
    </div>
  );
}

function CommandButton({ cmd, kbd, tone, icon }: { cmd: LiveCommand; kbd: string; tone: "blue" | "light"; icon: React.ReactNode }) {
  return (
    <ToolButton
      size="lg"
      tone={tone === "blue" ? "blue" : "outline"}
      className={tone === "light" ? "bg-white/10 text-white ring-white/15 hover:ring-white/40" : undefined}
      icon={icon}
      kbd={kbd}
      aria-keyshortcuts={kbd.toLowerCase()}
      title={cmd.enabled ? undefined : cmd.reason}
      disabled={!cmd.enabled}
      pending={cmd.pending}
      onClick={cmd.run}
    >
      {cmd.label}
    </ToolButton>
  );
}
