"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChevronDown, Play, RotateCcw } from "lucide-react";
import { PixelNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminImageUrl } from "@/lib/client/api";
import type { AdminGameRow, AdminQuestionRow, Round } from "@/lib/game/types";
import { ROUNDS } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { ToolButton } from "./controls";
import { ROUND_META } from "./format";
import type { Expect } from "./use-live-action";

type Pending = (key: string) => boolean;

/**
 * Rounds 1–4 as cards: questions played/total as pixel numbers and one square per question,
 * the round's main button (Start / Continue / Re-run, the last one asks first), and a "Pick a
 * question" list for running one by hand. Invalid moves are disabled with the reason as a title.
 * A re-run confirm acts on the state from when it opened (`expect`), so it can't land on whatever
 * auto-run moved to meanwhile.
 */
export function RoundCards({
  game,
  questions,
  finalists,
  busy,
  held,
  snapshot,
  pending,
  onStartRound,
  onStartQuestion,
  gameId,
}: {
  game: AdminGameRow;
  questions: AdminQuestionRow[];
  finalists: number;
  busy: boolean;
  /** True while a key's last move hasn't shown up in the live row yet. */
  held: (key: string) => boolean;
  /** The phase and question on screen now. */
  snapshot: () => Expect;
  pending: Pending;
  onStartRound: (round: Round, expect?: Expect) => Promise<unknown>;
  onStartQuestion: (q: AdminQuestionRow, expect?: Expect) => Promise<unknown>;
  gameId: string;
}) {
  const [confirm, setConfirm] = useState<
    { kind: "round"; round: Round; expect: Expect } | { kind: "question"; q: AdminQuestionRow; n: number; expect: Expect } | null
  >(null);
  const questionRunning = game.phase === "QUESTION";
  const done = new Set(game.completed_question_ids);

  return (
    <section aria-labelledby="rounds-title">
      <h2 id="rounds-title" className="text-[0.75rem] font-medium uppercase leading-none tracking-[0.14em] text-ink/70">
        Rounds
      </h2>
      <ul className="mt-4 grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {ROUNDS.map((r) => {
          const qs = questions.filter((q) => q.round === r);
          const total = game.progress?.totals?.[String(r)] ?? qs.length;
          const completed = game.progress?.completed?.[String(r)] ?? 0;
          const isCurrent = game.current_round === r && (game.phase === "QUESTION" || game.phase === "REVEAL");
          const allDone = total > 0 && completed >= total;
          const label = allDone ? "Re-run round" : completed > 0 ? "Continue round" : "Start round";
          const reason =
            total === 0
              ? "Add questions to this round first"
              : questionRunning
                ? "Reveal or skip the running question first"
                : r === 4 && finalists === 0
                  ? "Qualify the finalists first"
                  : undefined;
          return (
            <li
              key={r}
              className={cn(
                adminCard,
                "flex flex-col p-5 transition-[box-shadow] duration-200 sm:p-6",
                isCurrent && "ring-2 ring-blue",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em] text-ink/60">Round {r}</p>
                  <p className="mt-2.5 text-[1.1875rem] font-semibold leading-tight tracking-[-0.01em]">{ROUND_META[r].name}</p>
                  <p className="mt-1 text-[0.8125rem] font-light text-ink/60">{ROUND_META[r].detail}</p>
                </div>
                <p className="flex items-baseline gap-0.5 whitespace-nowrap" aria-label={`${completed} of ${total} played`}>
                  <PixelNumber value={completed} size="md" className={allDone ? "text-blue" : ""} />
                  <span className="font-pixel text-[1rem] text-ink/60">/{total}</span>
                </p>
              </div>

              <div aria-hidden className="mt-4 flex min-h-2 flex-wrap gap-1">
                {qs.map((q) => (
                  <span
                    key={q.id}
                    className={cn(
                      "h-2 w-4 rounded-[2px] transition-colors duration-300",
                      q.id === game.active_question_id && isCurrent ? "bg-pink" : done.has(q.id) ? "bg-blue" : "bg-line",
                    )}
                  />
                ))}
              </div>

              <div className="mt-5 flex flex-col gap-2">
                {total === 0 ? (
                  <Link
                    href={`/admin/games/${gameId}/questions?round=${r}`}
                    className="inline-flex h-11 w-fit items-center rounded-full bg-ink px-5 text-[0.875rem] font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-[#2a2a2a] active:scale-[0.97] motion-reduce:active:scale-100"
                  >
                    Add questions
                  </Link>
                ) : (
                  <ToolButton
                    tone={allDone ? "outline" : "blue"}
                    icon={allDone ? <RotateCcw aria-hidden /> : <Play aria-hidden className="fill-current" />}
                    disabled={Boolean(reason) || (busy && !pending(`round-${r}`)) || held(`round-${r}`)}
                    pending={pending(`round-${r}`)}
                    title={reason}
                    className="w-fit"
                    onClick={() => (allDone ? setConfirm({ kind: "round", round: r, expect: snapshot() }) : void onStartRound(r))}
                  >
                    {label}
                  </ToolButton>
                )}
                {/* Always present so every card's button sits on the same line. */}
                <p className="min-h-[1.125rem] text-[0.75rem] font-light leading-[1.125rem] text-ink/60">
                  {reason && total > 0 ? `${reason}.` : ""}
                </p>
              </div>

              {qs.length > 0 && (
                <QuestionPicker
                  questions={qs}
                  game={game}
                  done={done}
                  disabled={Boolean(reason) || busy}
                  held={held}
                  pending={pending}
                  onRun={(q, n) => (done.has(q.id) ? setConfirm({ kind: "question", q, n, expect: snapshot() }) : void onStartQuestion(q))}
                />
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="blue"
        title={confirm?.kind === "round" ? `Re-run round ${confirm.round}?` : `Replay question ${confirm?.kind === "question" ? confirm.n : ""}?`}
        description={
          confirm?.kind === "round"
            ? "Every question in it plays again. Answers and points already scored in this round are taken back first."
            : "It plays again with fresh slots. Answers and points already scored on it are taken back first."
        }
        confirmLabel={confirm?.kind === "round" ? "Re-run round" : "Replay question"}
        onConfirm={async () => {
          if (!confirm) return;
          const ok =
            confirm.kind === "round" ? await onStartRound(confirm.round, confirm.expect) : await onStartQuestion(confirm.q, confirm.expect);
          return ok !== undefined;
        }}
      />
    </section>
  );
}

function QuestionPicker({
  questions,
  game,
  done,
  disabled,
  held,
  pending,
  onRun,
}: {
  questions: AdminQuestionRow[];
  game: AdminGameRow;
  done: Set<string>;
  disabled: boolean;
  held: (key: string) => boolean;
  pending: Pending;
  onRun: (q: AdminQuestionRow, n: number) => void;
}) {
  return (
    <details className="group/qp mt-4 border-t border-line pt-3">
      <summary className="flex h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-[0.8125rem] font-medium text-ink/65 hover:text-ink [&::-webkit-details-marker]:hidden">
        Pick a question
        <ChevronDown aria-hidden className="size-4 transition-transform duration-200 ease-out group-open/qp:rotate-180" />
      </summary>
      <ol className="mt-1 flex flex-col">
        {questions.map((q, i) => {
          const isActive = q.id === game.active_question_id && (game.phase === "QUESTION" || game.phase === "REVEAL");
          const played = done.has(q.id);
          return (
            <li key={q.id} className="flex items-center gap-2 py-1.5">
              <span className="w-5 shrink-0 font-pixel text-[0.8125rem] text-ink/60">{i + 1}</span>
              {/* The question's pictures, so the host knows which one they're about to run. */}
              <span className="flex min-w-0 flex-1 items-center gap-1" title={q.prompt}>
                {q.images.map((img) => {
                  const ai = q.type === "binary" ? q.correct_answer === "AI" : img.is_ai;
                  return (
                    // eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail behind the session cookie
                    <img
                      key={img.id}
                      src={adminImageUrl(img.id)}
                      alt={ai ? "AI picture" : "Real picture"}
                      width={40}
                      height={40}
                      decoding="async"
                      draggable={false}
                      className={cn("size-10 shrink-0 rounded-md bg-paper-dim object-cover", ai && "ring-2 ring-pink")}
                    />
                  );
                })}
              </span>
              {played && !isActive && <Check aria-label="Played" className="size-4 shrink-0 text-blue" strokeWidth={2.6} />}
              {isActive ? (
                <span className="shrink-0 rounded-full bg-pink/25 px-2 py-1 text-[0.6875rem] font-semibold leading-none">On stage</span>
              ) : (
                <button
                  type="button"
                  disabled={disabled || held(`q-${q.id}`)}
                  onClick={() => onRun(q, i + 1)}
                  aria-label={`${played ? "Replay" : "Run"} round ${q.round} question ${i + 1}`}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-semibold text-blue ring-1 ring-inset ring-line transition-[transform,box-shadow] duration-150 ease-out hover:ring-blue/40 active:scale-[0.96] disabled:opacity-40 motion-reduce:active:scale-100"
                >
                  {pending(`q-${q.id}`) ? "…" : played ? "Replay" : "Run"}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}
