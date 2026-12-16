"use client";

import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Plus, Shuffle, Trash2 } from "lucide-react";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminImageUrl, deleteQuestion, reorderQuestions } from "@/lib/client/api";
import { ROUNDS, type AdminQuestionRow, type Round } from "@/lib/game/types";
import { adminCard, adminLabel, adminPoster, adminPress } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { SectionHead, ToolButton } from "./controls";
import { asRound, ROUND_META } from "./format";
import { useGameConsole } from "./game-console";
import { QuestionUploader } from "./question-uploader";
import { useAction } from "./use-action";

/**
 * The question bank, round by round, as image-first cards: each AI image ringed in pink and tagged,
 * the answer, reorder with the arrows (or shuffle a round), delete (asks first). The round's
 * shared prompt shows once in its header. Beside it the uploader; above it jump links per round.
 */
export function QuestionsTab() {
  const { questions, questionsLoaded, refreshQuestions, gameId, game } = useGameConsole();
  const params = useSearchParams();
  const [round, setRound] = useState<Round>(() => asRound(Number(params.get("round") ?? 1)));
  const asideRef = useRef<HTMLElement>(null);

  // Side by side (lg and up) the uploader is already in view; stacked, bring it up.
  function addHere(r: Round) {
    setRound(r);
    if (window.matchMedia("(min-width: 64rem)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    asideRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }
  const { run, pending, busy } = useAction();
  const [toDelete, setToDelete] = useState<{ q: AdminQuestionRow; n: number } | null>(null);
  // Optimistic order while a reorder is in flight; dropped as soon as fresh rows arrive.
  const [optimistic, setOptimistic] = useState<{ basis: AdminQuestionRow[]; round: number; ids: string[] } | null>(null);
  const order = optimistic && optimistic.basis === questions ? optimistic : null;

  const byRound = (r: Round) => {
    const list = questions.filter((q) => q.round === r);
    if (order?.round !== r) return list;
    const at = new Map(order.ids.map((id, i) => [id, i]));
    return [...list].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  };

  const reorder = async (r: Round, ids: string[], key: string) => {
    setOptimistic({ basis: questions, round: r, ids });
    await run(key, async () => {
      await reorderQuestions(gameId, r, ids);
      await refreshQuestions();
    });
  };

  const move = (r: Round, list: AdminQuestionRow[], i: number, dir: -1 | 1) => {
    const ids = list.map((q) => q.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void reorder(r, ids, `move-${list[i].id}`);
  };

  const shuffle = (r: Round, list: AdminQuestionRow[]) => {
    void reorder(r, shuffled(list.map((q) => q.id)), `shuffle-${r}`);
  };

  const live = game.phase === "QUESTION" || game.phase === "REVEAL";
  const done = new Set(game.completed_question_ids);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section aria-labelledby="bank-title" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHead as="h2" title={<span id="bank-title">Question bank</span>} count={questions.length} />
          <RoundJump counts={ROUNDS.map((r) => byRound(r).length)} />
        </div>

        <div className="mt-5 flex flex-col gap-6">
          {ROUNDS.map((r) => {
            const list = byRound(r);
            const prompt = commonPrompt(list);
            const adding = round === r;
            return (
              <section
                key={r}
                id={`round-${r}`}
                aria-labelledby={`bank-r${r}`}
                className={cn(adminCard, "scroll-mt-6 overflow-hidden transition-shadow duration-300", adding && "ring-2 ring-blue")}
              >
                <header className="flex flex-wrap items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
                  <div className="min-w-0">
                    <p className={cn(adminLabel, "flex items-center gap-2 text-ink/60")}>
                      Round {r}
                      <span aria-hidden className="h-px w-5 bg-ink/15" />
                      {ROUND_META[r].detail}
                    </p>
                    <h3 id={`bank-r${r}`} className="mt-2.5 flex items-center gap-3">
                      <span className={cn(adminPoster, "text-[1.625rem] text-ink sm:text-[1.875rem]")}>{ROUND_META[r].name}</span>
                      <span className="grid h-7 min-w-7 place-items-center rounded-full bg-pink px-2 font-pixel text-[0.875rem] leading-none text-ink">
                        {list.length}
                        <span className="sr-only"> {list.length === 1 ? "question" : "questions"}</span>
                      </span>
                    </h3>
                    {prompt && <p className="mt-2 text-[0.875rem] text-ink/70">Players see: “{prompt}”</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {list.length > 1 && (
                      <ToolButton
                        size="sm"
                        tone="quiet"
                        icon={<Shuffle aria-hidden />}
                        pending={pending(`shuffle-${r}`)}
                        disabled={busy}
                        onClick={() => shuffle(r, list)}
                      >
                        Shuffle
                      </ToolButton>
                    )}
                    <ToolButton
                      size="sm"
                      tone={adding ? "ink" : "outline"}
                      icon={adding ? undefined : <Plus aria-hidden />}
                      onClick={() => addHere(r)}
                      aria-pressed={adding}
                    >
                      {adding ? "Adding here" : "Add here"}
                    </ToolButton>
                  </div>
                </header>
                {!questionsLoaded ? (
                  <ul aria-hidden className="grid grid-cols-2 gap-3 border-t border-line p-4 sm:grid-cols-3 sm:p-5 2xl:grid-cols-4">
                    {[0, 1, 2].map((i) => (
                      <li key={i} className="aspect-[4/5] animate-pulse rounded-[20px] bg-paper-dim motion-reduce:animate-none" />
                    ))}
                  </ul>
                ) : list.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => addHere(r)}
                    className="mx-4 mb-4 flex w-[calc(100%-2rem)] flex-col items-center gap-2 rounded-[20px] border-2 border-dashed border-line px-6 py-10 text-center transition-colors hover:border-ink/25 hover:bg-mist sm:mx-5 sm:mb-5 sm:w-[calc(100%-2.5rem)]"
                  >
                    <span className="grid size-10 place-items-center rounded-full bg-ink text-white">
                      <Plus aria-hidden className="size-5" />
                    </span>
                    <span className="text-[0.9375rem] font-semibold text-ink">No questions yet</span>
                    <span className="text-[0.8125rem] text-ink/60">{ROUND_META[r].detail}. Add one with the uploader.</span>
                  </button>
                ) : (
                  <ol className="grid grid-cols-2 gap-3 border-t border-line p-4 sm:grid-cols-3 sm:gap-4 sm:p-5 2xl:grid-cols-4">
                    {list.map((q, i) => {
                      const onStage = live && q.id === game.active_question_id;
                      return (
                        <QuestionCard
                          key={q.id}
                          q={q}
                          n={i + 1}
                          showPrompt={q.prompt !== prompt}
                          onStage={onStage}
                          played={done.has(q.id) && !onStage}
                          first={i === 0}
                          last={i === list.length - 1}
                          busy={busy}
                          onMove={(dir) => move(r, list, i, dir)}
                          onDelete={() => setToDelete({ q, n: i + 1 })}
                        />
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      </section>

      <aside ref={asideRef} className="min-w-0 scroll-mt-6 lg:sticky lg:top-6 lg:self-start">
        <QuestionUploader gameId={gameId} round={round} onRoundChange={setRound} onCreated={() => refreshQuestions()} />
      </aside>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={toDelete ? `Delete question ${toDelete.n} of round ${toDelete.q.round}?` : "Delete question?"}
        description="Its images and any answers to it are deleted. This can't be undone."
        confirmLabel="Delete question"
        onConfirm={async () => {
          if (!toDelete) return;
          const ok = await run(
            `del-${toDelete.q.id}`,
            async () => {
              await deleteQuestion(gameId, toDelete.q.id);
              await refreshQuestions();
              return true;
            },
            { success: "Question deleted" },
          );
          return ok === true;
        }}
      />
    </div>
  );
}

/** The prompt most of a round's questions share, shown once in the round's header. */
function commonPrompt(list: AdminQuestionRow[]): string | null {
  if (list.length === 0) return null;
  const tally = new Map<string, number>();
  for (const q of list) tally.set(q.prompt, (tally.get(q.prompt) ?? 0) + 1);
  return [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Jump links to each round, with its count: one pill bar, as the console's other segmented controls. */
function RoundJump({ counts }: { counts: number[] }) {
  const reduce = useReducedMotion();
  return (
    <nav aria-label="Jump to a round" className="max-w-full">
      <ul className="flex gap-1 rounded-full border border-ink/[0.05] bg-white p-1 shadow-[0_1px_2px_rgb(10_10_10/0.04)]">
        {ROUNDS.map((r, i) => (
          <li key={r}>
            <a
              href={`#round-${r}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(`round-${r}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
              }}
              className={cn(adminLabel, adminPress, "flex h-9 items-center gap-1.5 rounded-full px-3 text-ink/70 hover:bg-paper-dim hover:text-ink")}
            >
              R{r}
              <span className="font-pixel text-[0.8125rem] tracking-normal text-ink/45">{counts[i]}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * One question as an image-first card: the picture(s) large, every AI one ringed in pink and tagged,
 * the number and the answer under it, and the tools (move earlier, later, delete) at the foot.
 */
function QuestionCard({
  q,
  n,
  showPrompt,
  onStage,
  played,
  first,
  last,
  busy,
  onMove,
  onDelete,
}: {
  q: AdminQuestionRow;
  n: number;
  showPrompt: boolean;
  onStage: boolean;
  played: boolean;
  first: boolean;
  last: boolean;
  busy: boolean;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const binary = q.type === "binary";
  const aiNumbers = q.images.flatMap((img, i) => (img.is_ai ? [i + 1] : []));
  const answer = binary
    ? q.correct_answer === "AI"
      ? "AI"
      : "Human"
    : aiNumbers.length
      ? `AI ${aiNumbers.map((k) => `#${k}`).join(", ")}`
      : "No AI";
  const aiAnswer = binary ? q.correct_answer === "AI" : aiNumbers.length > 0;
  return (
    <li className="group/card flex min-w-0 flex-col rounded-[22px] bg-white p-2 ring-1 ring-ink/[0.06] transition-[box-shadow,transform] duration-200 ease-out [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[0_18px_36px_-24px_rgb(10_10_10/0.45)] motion-reduce:hover:translate-y-0">
      <div className="relative">
        <Thumbs q={q} />
        <span className="absolute left-2 top-2 grid h-7 min-w-7 place-items-center rounded-full bg-white/95 px-2 font-pixel text-[0.875rem] leading-none text-ink shadow-[0_2px_8px_rgb(10_10_10/0.15)]">
          {n}
        </span>
        {(onStage || played) && (
          <span className="absolute right-2 top-2">
            {onStage ? (
              <Chip tone="live" size="sm">
                On stage
              </Chip>
            ) : (
              <Chip tone="blue" size="sm">
                Played
              </Chip>
            )}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1.5">
          <span
            className={cn(
              "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full px-2 text-[0.6875rem] font-bold uppercase tracking-[0.08em] sm:px-2.5",
              aiAnswer ? "bg-pink text-ink" : "bg-paper-dim text-ink ring-1 ring-inset ring-line",
            )}
          >
            {answer}
          </span>
          <div className="-mr-1 flex items-center">
            <IconTool label={`Move question ${n} earlier`} disabled={first || busy} onClick={() => onMove(-1)}>
              <ArrowLeft aria-hidden />
            </IconTool>
            <IconTool label={`Move question ${n} later`} disabled={last || busy} onClick={() => onMove(1)}>
              <ArrowRight aria-hidden />
            </IconTool>
            <IconTool
              label={onStage ? "On stage: move on before deleting" : `Delete question ${n}`}
              tone="danger"
              disabled={onStage}
              onClick={onDelete}
            >
              <Trash2 aria-hidden />
            </IconTool>
          </div>
        </div>
        {showPrompt && <p className="mt-2 line-clamp-2 text-[0.8125rem] font-medium leading-snug text-ink">{q.prompt}</p>}
        {q.explanation && <p className="mt-1.5 line-clamp-2 text-[0.75rem] leading-snug text-ink/60">{q.explanation}</p>}
      </div>
    </li>
  );
}

/** Fisher–Yates; runs only from a click. */
function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function Thumbs({ q }: { q: AdminQuestionRow }) {
  const binary = q.type === "binary";
  const four = q.images.length > 2;
  return (
    <div className={cn("grid aspect-[4/3] gap-1 overflow-hidden rounded-[16px] bg-paper-dim", binary ? "grid-cols-1" : four ? "grid-cols-2 grid-rows-2" : "grid-cols-2")}>
      {q.images.map((img, i) => {
        const ai = binary ? q.correct_answer === "AI" : img.is_ai;
        return (
          <span key={img.id} className="relative block min-h-0 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail behind the session cookie */}
            <img
              src={adminImageUrl(img.id)}
              alt={binary ? (ai ? "AI image" : "Human image") : `Image ${i + 1}${ai ? ", AI" : ", real"}`}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="size-full bg-paper-dim object-cover"
            />
            {!binary && ai && (
              <>
                <span aria-hidden className="pointer-events-none absolute inset-0 ring-[3px] ring-inset ring-pink" />
                <span className="absolute bottom-1.5 left-1.5 rounded-full bg-pink px-1.5 py-0.5 text-[0.625rem] font-bold uppercase leading-none tracking-[0.06em] text-ink">
                  AI
                </span>
              </>
            )}
          </span>
        );
      })}
    </div>
  );
}

function IconTool({
  label,
  tone = "neutral",
  children,
  ...rest
}: { label: string; tone?: "neutral" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-8 place-items-center rounded-full sm:size-9 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.92] disabled:opacity-30 motion-reduce:active:scale-100 [&_svg]:size-4",
        tone === "danger" ? "text-ink/60 enabled:hover:bg-pink-50 enabled:hover:text-pink-deep" : "text-ink/60 enabled:hover:bg-paper-dim enabled:hover:text-ink",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
