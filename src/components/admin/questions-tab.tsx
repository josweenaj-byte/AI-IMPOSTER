"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Shuffle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminImageUrl, copyQuestions, deleteQuestion, listGames, reorderQuestions, type GameSummary } from "@/lib/client/api";
import { ROUNDS, type AdminQuestionRow, type Round } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { SectionHead, ToolButton } from "./controls";
import { asRound, plural, ROUND_META } from "./format";
import { useGameConsole } from "./game-console";
import { QuestionUploader } from "./question-uploader";
import { Select } from "./select";
import { useAction } from "./use-action";

/**
 * The question bank, round by round: thumbnails (the AI image ringed in pink and tagged), the
 * prompt and explanation, reorder with the arrows (or shuffle a round), delete (asks first).
 * Beside it the uploader, and above it "copy from another game".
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
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <section aria-labelledby="bank-title" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHead as="h2" title={<span id="bank-title">Question bank</span>} count={questions.length} />
          <CopyFrom
            gameId={gameId}
            onCopied={async () => {
              await refreshQuestions();
            }}
          />
        </div>

        <div className="mt-5 flex flex-col gap-8">
          {ROUNDS.map((r) => {
            const list = byRound(r);
            return (
              <section key={r} aria-labelledby={`bank-r${r}`} className={cn(adminCard, "overflow-hidden")}>
                <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                  <div className="flex items-baseline gap-3">
                    <h3 id={`bank-r${r}`} className="text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em]">
                      Round {r}
                    </h3>
                    <span className="text-[0.9375rem] font-normal">{ROUND_META[r].name}</span>
                    <span className="text-[0.8125rem] font-light text-ink/60">{plural(list.length, "question")}</span>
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
                    <ToolButton size="sm" tone={round === r ? "ink" : "outline"} onClick={() => addHere(r)} aria-pressed={round === r}>
                      {round === r ? "Adding here" : "Add here"}
                    </ToolButton>
                  </div>
                </header>
                {!questionsLoaded ? (
                  <p className="border-t border-line px-6 py-8 text-[0.875rem] font-light text-ink/60">Loading…</p>
                ) : list.length === 0 ? (
                  <p className="border-t border-line px-6 py-8 text-[0.875rem] font-light text-ink/60">
                    No questions yet. {ROUND_META[r].detail}: add one with the uploader on the right.
                  </p>
                ) : (
                  <ol>
                    {list.map((q, i) => {
                      const onStage = live && q.id === game.active_question_id;
                      return (
                        <li key={q.id} className="flex items-center gap-4 border-t border-line px-5 py-4 sm:px-6">
                          <span className="w-6 shrink-0 text-right font-pixel text-[1rem] text-ink/60">{i + 1}</span>
                          <Thumbs q={q} />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[0.9375rem] leading-snug">{q.prompt}</p>
                            {q.explanation && (
                              <p className="mt-1 line-clamp-2 text-[0.8125rem] font-light leading-snug text-ink/60">{q.explanation}</p>
                            )}
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {onStage && (
                                <Chip tone="live" size="sm">
                                  On stage
                                </Chip>
                              )}
                              {done.has(q.id) && !onStage && (
                                <Chip tone="blue" size="sm">
                                  Played
                                </Chip>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <IconTool label={`Move question ${i + 1} up`} disabled={i === 0 || busy} onClick={() => move(r, list, i, -1)}>
                              <ArrowUp aria-hidden />
                            </IconTool>
                            <IconTool
                              label={`Move question ${i + 1} down`}
                              disabled={i === list.length - 1 || busy}
                              onClick={() => move(r, list, i, 1)}
                            >
                              <ArrowDown aria-hidden />
                            </IconTool>
                            <IconTool
                              label={onStage ? "On stage: move on before deleting" : `Delete question ${i + 1}`}
                              tone="danger"
                              disabled={onStage}
                              onClick={() => setToDelete({ q, n: i + 1 })}
                            >
                              <Trash2 aria-hidden />
                            </IconTool>
                          </div>
                        </li>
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
  return (
    <div className={cn("grid shrink-0 gap-1", binary ? "grid-cols-1" : q.images.length > 2 ? "grid-cols-4" : "grid-cols-2")}>
      {q.images.map((img) => {
        const ai = binary ? q.correct_answer === "AI" : img.is_ai;
        return (
          <span key={img.id} className="relative block">
            {/* eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail behind the session cookie */}
            <img
              src={adminImageUrl(img.id)}
              alt={ai ? "AI image" : "Human image"}
              width={binary ? 96 : 56}
              height={binary ? 64 : 56}
              loading="lazy"
              decoding="async"
              className={cn(
                "rounded-lg bg-paper-dim object-cover",
                binary ? "h-16 w-24" : "size-14",
                ai ? "ring-[3px] ring-pink ring-offset-1 ring-offset-white" : "",
              )}
            />
            {(ai || binary) && (
              <span
                className={cn(
                  "absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full px-1.5 py-0.5 text-[0.625rem] font-bold uppercase leading-none tracking-[0.06em]",
                  ai ? "bg-pink text-ink" : "bg-white text-ink ring-1 ring-line",
                )}
              >
                {ai ? "AI" : "Human"}
              </span>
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
        "grid size-9 place-items-center rounded-full transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.92] disabled:opacity-30 motion-reduce:active:scale-100 [&_svg]:size-4",
        tone === "danger" ? "text-ink/60 enabled:hover:bg-pink-50 enabled:hover:text-pink-deep" : "text-ink/60 enabled:hover:bg-paper-dim enabled:hover:text-ink",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** "Copy questions from" another game that has some. Appends; nothing here is overwritten. */
function CopyFrom({ gameId, onCopied }: { gameId: string; onCopied: () => Promise<void> }) {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [from, setFrom] = useState("");
  const { run, pending } = useAction();

  useEffect(() => {
    let alive = true;
    listGames()
      .then((list) => alive && setGames(list.filter((g) => g.id !== gameId && g.question_count > 0)))
      .catch(() => alive && setGames([]));
    return () => {
      alive = false;
    };
  }, [gameId]);

  if (games !== null && games.length === 0) return null;
  const chosen = games?.find((g) => g.id === from);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Select label="Copy questions from" hideLabel size="sm" value={from} onChange={(e) => setFrom(e.target.value)} className="w-64" disabled={!games}>
        <option value="">Copy from another game…</option>
        {games?.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name} ({g.code}) · {g.question_count}
          </option>
        ))}
      </Select>
      <ToolButton
        size="sm"
        tone="ink"
        className="h-10"
        icon={<Copy aria-hidden />}
        disabled={!from}
        pending={pending("copy")}
        onClick={async () => {
          const res = await run("copy", () => copyQuestions(gameId, from), {});
          if (res) {
            await onCopied();
            toast.success(`Copied ${plural(res.copied, "question")}`, { description: chosen ? `From ${chosen.name}` : undefined });
            setFrom("");
          }
        }}
      >
        Copy
      </ToolButton>
    </div>
  );
}
