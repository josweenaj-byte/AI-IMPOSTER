"use client";

import { useEffect, useRef, useState } from "react";
import { DoorOpen, RotateCcw, Trophy, Users } from "lucide-react";
import { adminAction, type AdminAction } from "@/lib/client/api";
import { usesFinaleScore } from "@/lib/game/rules";
import type { AdminQuestionRow, RankedRow, Round } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { adminCard } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { Segmented, Toggle, ToolButton } from "./controls";
import { asRound, plural } from "./format";
import { useGameConsole } from "./game-console";
import { LiveLeaderboard } from "./live-leaderboard";
import { NowPanel, type LiveCommand } from "./now-panel";
import { RoundCards } from "./round-cards";
import { useLiveAction, type Expect } from "./use-live-action";

type Confirm = "qualify" | "podium" | "lobby" | "reset" | null;

/**
 * The control room. Every button is disabled when its move is invalid in the current phase (with
 * the reason as a title), anything that throws work away asks first, and the three moves a host
 * makes all night have keys: R reveal, N next/skip, L leaderboard. Keys are ignored while typing,
 * with a modifier held, on key repeat, or while a dialog is open.
 *
 * Every move that depends on where the game is carries the phase and question on this screen (a
 * confirm dialog keeps the ones from when it opened), so a press that races auto-run is refused
 * by the server with a calm toast instead of skipping the next question. A control whose move
 * just succeeded stays off until the live row shows the change.
 */
export function LiveTab() {
  const { game, live, questions, gameId, isOnline } = useGameConsole();
  const { act: send, run, pending, busy, held, snapshot } = useLiveAction(gameId, game);
  const [confirm, setConfirmKind] = useState<Confirm>(null);
  // The state the host saw when a confirm dialog opened: confirming acts on that, not on whatever
  // the game moved to while the dialog was up.
  const confirmFrom = useRef<Expect | null>(null);
  const setConfirm = (kind: Confirm) => {
    if (kind) confirmFrom.current = snapshot();
    setConfirmKind(kind);
  };
  const fromConfirm = () => confirmFrom.current ?? undefined;
  const [finalistCount, setFinalistCount] = useState<4 | 5>(game.settings.finalistCount);
  const [keepPlayers, setKeepPlayers] = useState(true);

  /** A phase-sensitive move: sent with the phase/question on screen (or `expect`), held after success. */
  const act = (key: string, action: AdminAction, success?: string, expect?: Expect) => send(key, action, { success, expect });
  const off = (key: string) => busy || held(key);

  const phase = game.phase;
  const round = asRound(game.current_round);
  const leaderboard = live.leaderboard;
  const finalists = leaderboard.filter((p) => p.qualified).length;
  const nothingPlayed = Object.values(game.progress.completed).every((n) => !n);
  const online = leaderboard.filter((p) => isOnline(p.id)).length;
  const totals = game.progress?.totals ?? {};
  const completed = game.progress?.completed ?? {};
  const roundLeft = (totals[String(round)] ?? 0) - (completed[String(round)] ?? 0);

  // Countdown readings re-anchor whenever the row changes; the ring runs on its own in between.
  const endsAt = game.question_ends_at ? new Date(game.question_ends_at).getTime() : null;
  const nextAt = game.auto_next_at ? new Date(game.auto_next_at).getTime() : null;
  const remainingMs = endsAt === null ? 0 : Math.max(0, endsAt - live.now());
  const nextInMs = phase === "REVEAL" && game.auto_run && nextAt !== null ? Math.max(0, nextAt - live.now()) : null;

  const commands: { reveal: LiveCommand; next: LiveCommand; leaderboard: LiveCommand } = {
    reveal: {
      label: "Reveal",
      enabled: phase === "QUESTION" && !off("reveal"),
      reason: phase === "QUESTION" ? undefined : "No question is running",
      pending: pending("reveal"),
      run: () => void act("reveal", { action: "reveal" }),
    },
    next: {
      label:
        phase === "QUESTION"
          ? "Skip to next"
          : phase === "REVEAL" && roundLeft <= 0
            ? round === 4
              ? "Finish: podium"
              : "Finish round"
            : "Next question",
      enabled: (phase === "QUESTION" || phase === "REVEAL") && !off("next"),
      reason: "Only during a question or its reveal",
      pending: pending("next"),
      run: () => void act("next", { action: "skip" }),
    },
    leaderboard: {
      label: "Leaderboard",
      enabled: phase !== "QUESTION" && phase !== "LEADERBOARD" && !off("leaderboard"),
      reason: phase === "QUESTION" ? "Reveal the question first" : "Already on screen",
      pending: pending("leaderboard"),
      run: () => void act("leaderboard", { action: "show_leaderboard" }),
    },
  };

  // Keyboard shortcuts. The ref keeps the listener stable while commands change every render.
  const cmdRef = useRef(commands);
  useEffect(() => {
    cmdRef.current = commands;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector("dialog[open]")) return;
      const key = e.key.toLowerCase();
      const cmd = key === "r" ? cmdRef.current.reveal : key === "n" ? cmdRef.current.next : key === "l" ? cmdRef.current.leaderboard : null;
      if (!cmd) return;
      e.preventDefault();
      if (cmd.enabled) cmd.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startRound = (r: Round, expect?: Expect) => act(`round-${r}`, { action: "start_round", round: r }, undefined, expect);
  const startQuestion = (q: AdminQuestionRow, expect?: Expect) =>
    act(`q-${q.id}`, { action: "start_question", questionId: q.id }, undefined, expect);
  const toggleFinalist = (p: RankedRow) =>
    void run(`fin-${p.id}`, () => adminAction(gameId, { action: "toggle_finalist", playerId: p.id }), {
      success: p.qualified ? `${p.name} is no longer a finalist` : `${p.name} is a finalist`,
    });

  const questionRunning = phase === "QUESTION";
  const finaleDone = (totals["4"] ?? 0) > 0 && (completed["4"] ?? 0) >= (totals["4"] ?? 0);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22.5rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-w-0 flex-col gap-8">
        <NowPanel
          game={game}
          votes={live.votes ?? []}
          leaderboard={leaderboard}
          questions={questions}
          online={online}
          remainingMs={remainingMs}
          nextInMs={nextInMs}
          commands={commands}
          stopAuto={{
            visible: game.auto_run,
            pending: pending("stop"),
            // Not phase-sensitive: stopping auto-run is right whatever question is up.
            run: () =>
              void run("stop", () => adminAction(gameId, { action: "stop_auto" }), {
                success: "Auto-run stopped. You're running it by hand.",
              }),
          }}
        />

        <RoundCards
          game={game}
          questions={questions}
          finalists={finalists}
          busy={busy}
          held={held}
          snapshot={snapshot}
          pending={pending}
          onStartRound={startRound}
          onStartQuestion={startQuestion}
          gameId={gameId}
        />

        <section aria-labelledby="flow-title">
          <h2 id="flow-title" className="text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em] text-ink">
            Finale and game
          </h2>
          <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className={cn(adminCard, "flex flex-col gap-4 p-5 sm:p-6")}>
              <div>
                <p className="text-[1.0625rem] font-semibold tracking-[-0.01em]">Qualify the finalists</p>
                <p className="mt-1 text-[0.8125rem] font-light text-ink/60">
                  Takes the top players by score into round 4. Fine-tune with the stars on the leaderboard.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  label="Finalists"
                  value={finalistCount}
                  onChange={setFinalistCount}
                  options={[
                    { value: 4, label: "Top 4" },
                    { value: 5, label: "Top 5" },
                  ]}
                />
                <ToolButton
                  tone="blue"
                  icon={<Users aria-hidden />}
                  disabled={questionRunning || off("qualify") || leaderboard.length === 0}
                  title={questionRunning ? "Reveal the question first" : leaderboard.length === 0 ? "No players yet" : undefined}
                  pending={pending("qualify")}
                  onClick={() =>
                    finalists > 0 ? setConfirm("qualify") : void act("qualify", { action: "qualify", count: finalistCount }, `Top ${finalistCount} qualified`)
                  }
                >
                  Qualify top {finalistCount}
                </ToolButton>
              </div>
            </div>
            <div className={cn(adminCard, "flex flex-col gap-2 p-5 sm:p-6")}>
              <ToolButton
                tone="ink"
                icon={<Trophy aria-hidden />}
                className="justify-start"
                disabled={questionRunning || phase === "FINALE_PODIUM" || nothingPlayed || off("podium")}
                title={
                  questionRunning
                    ? "Reveal the question first"
                    : phase === "FINALE_PODIUM"
                      ? "Already on screen"
                      : nothingPlayed
                        ? "Play a round first"
                        : undefined
                }
                pending={pending("podium")}
                onClick={() => (finaleDone ? void act("podium", { action: "podium" }) : setConfirm("podium"))}
              >
                Show the podium
              </ToolButton>
              <ToolButton
                tone="outline"
                icon={<DoorOpen aria-hidden />}
                className="justify-start"
                disabled={phase === "LOBBY" || off("lobby")}
                title={phase === "LOBBY" ? "Already in the lobby" : undefined}
                pending={pending("lobby")}
                onClick={() => (questionRunning ? setConfirm("lobby") : void act("lobby", { action: "lobby" }))}
              >
                Back to lobby
              </ToolButton>
              <ToolButton
                tone="danger"
                icon={<RotateCcw aria-hidden />}
                className="justify-start"
                disabled={busy}
                pending={pending("reset")}
                onClick={() => setConfirm("reset")}
              >
                Reset game…
              </ToolButton>
            </div>
          </div>
        </section>
      </div>

      <aside className="min-w-0 xl:sticky xl:top-6 xl:self-start">
        <LiveLeaderboard
          rows={leaderboard}
          isOnline={isOnline}
          onToggleFinalist={toggleFinalist}
          pending={pending}
          finaleScores={usesFinaleScore(game.settings, phase, game.current_round)}
        />
      </aside>

      <ConfirmDialog
        open={confirm === "qualify"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="blue"
        title={`Re-qualify the top ${finalistCount}?`}
        description={`${plural(finalists, "player is", "players are")} finalists now. Qualifying again picks the top ${finalistCount} by score and clears finale points.`}
        confirmLabel={`Qualify top ${finalistCount}`}
        onConfirm={async () =>
          (await act("qualify", { action: "qualify", count: finalistCount }, `Top ${finalistCount} qualified`, fromConfirm())) !== undefined
        }
      />
      <ConfirmDialog
        open={confirm === "podium"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="blue"
        title="Show the podium now?"
        description="The finale hasn't been played to the end. The podium ranks the scores as they stand."
        confirmLabel="Show the podium"
        onConfirm={async () => (await act("podium", { action: "podium" }, undefined, fromConfirm())) !== undefined}
      />
      <ConfirmDialog
        open={confirm === "lobby"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Leave the running question?"
        description="It stops without a reveal and nobody scores on it. You can run it again later."
        confirmLabel="Back to lobby"
        onConfirm={async () => (await act("lobby", { action: "lobby" }, undefined, fromConfirm())) !== undefined}
      />
      <ConfirmDialog
        open={confirm === "reset"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Reset the game?"
        description="Every answer and score is wiped and the game goes back to the lobby. Questions stay. This can't be undone."
        confirmLabel={keepPlayers ? "Reset scores" : "Reset and remove players"}
        onConfirm={async () =>
          // Reset is right from any phase, so it isn't tied to what was on screen.
          (await run("reset", () => adminAction(gameId, { action: "reset", keepPlayers }), {
            success: keepPlayers ? "Game reset. Players kept." : "Game reset. Players removed.",
          })) !== undefined
        }
      >
        <Toggle
          checked={keepPlayers}
          onChange={setKeepPlayers}
          label="Keep players"
          description={
            keepPlayers
              ? `${plural(leaderboard.length, "player")} stay joined with 0 points.`
              : `${plural(leaderboard.length, "player")} are removed and must join again.`
          }
          className="rounded-tile bg-paper-dim p-4"
        />
      </ConfirmDialog>
    </div>
  );
}
