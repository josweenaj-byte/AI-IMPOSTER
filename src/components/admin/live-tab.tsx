"use client";

import { useEffect, useRef, useState } from "react";
import { DoorOpen, RotateCcw, Trophy, Users } from "lucide-react";
import { adminAction, type AdminAction } from "@/lib/client/api";
import { usesFinaleScore } from "@/lib/game/rules";
import type { AdminQuestionRow, RankedRow, Round } from "@/lib/game/types";
import { ConfirmDialog } from "./confirm-dialog";
import { Segmented, Toggle, ToolButton } from "./controls";
import { asRound, plural } from "./format";
import { useGameConsole } from "./game-console";
import { LiveLeaderboard } from "./live-leaderboard";
import { NowPanel, type LiveCommand } from "./now-panel";
import { RoundCards } from "./round-cards";
import { useAction } from "./use-action";

type Confirm = "qualify" | "podium" | "lobby" | "reset" | null;

/**
 * The control room. Every button is disabled when its move is invalid in the current phase (with
 * the reason as a title), anything that throws work away asks first, and the three moves a host
 * makes all night have keys: R reveal, N next/skip, L leaderboard. Keys are ignored while typing,
 * with a modifier held, on key repeat, or while a dialog is open.
 */
export function LiveTab() {
  const { game, live, questions, gameId, isOnline } = useGameConsole();
  const { run, pending, busy } = useAction();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [finalistCount, setFinalistCount] = useState<4 | 5>(game.settings.finalistCount);
  const [keepPlayers, setKeepPlayers] = useState(true);

  const act = (key: string, action: AdminAction, success?: string) => run(key, () => adminAction(gameId, action), { success });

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
      enabled: phase === "QUESTION" && !busy,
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
      enabled: (phase === "QUESTION" || phase === "REVEAL") && !busy,
      reason: "Only during a question or its reveal",
      pending: pending("next"),
      run: () => void act("next", { action: "skip" }),
    },
    leaderboard: {
      label: "Leaderboard",
      enabled: phase !== "QUESTION" && phase !== "LEADERBOARD" && !busy,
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

  const startRound = (r: Round) => act(`round-${r}`, { action: "start_round", round: r });
  const startQuestion = (q: AdminQuestionRow) => act(`q-${q.id}`, { action: "start_question", questionId: q.id });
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
            run: () => void act("stop", { action: "stop_auto" }, "Auto-run stopped. You're running it by hand."),
          }}
        />

        <RoundCards
          game={game}
          questions={questions}
          finalists={finalists}
          busy={busy}
          pending={pending}
          onStartRound={startRound}
          onStartQuestion={startQuestion}
          gameId={gameId}
        />

        <section aria-labelledby="flow-title">
          <h2 id="flow-title" className="text-[0.75rem] font-medium uppercase leading-none tracking-[0.14em] text-ink/70">
            Finale and game
          </h2>
          <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4 rounded-panel bg-paper-dim p-5">
              <div>
                <p className="text-[1rem] font-normal tracking-[-0.01em]">Qualify the finalists</p>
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
                  disabled={questionRunning || busy || leaderboard.length === 0}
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
            <div className="flex flex-col gap-2 rounded-panel p-5 ring-1 ring-inset ring-line">
              <ToolButton
                tone="ink"
                icon={<Trophy aria-hidden />}
                className="justify-start"
                disabled={questionRunning || phase === "FINALE_PODIUM" || nothingPlayed || busy}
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
                disabled={phase === "LOBBY" || busy}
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
        onConfirm={async () => (await act("qualify", { action: "qualify", count: finalistCount }, `Top ${finalistCount} qualified`)) !== undefined}
      />
      <ConfirmDialog
        open={confirm === "podium"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="blue"
        title="Show the podium now?"
        description="The finale hasn't been played to the end. The podium ranks the scores as they stand."
        confirmLabel="Show the podium"
        onConfirm={async () => (await act("podium", { action: "podium" })) !== undefined}
      />
      <ConfirmDialog
        open={confirm === "lobby"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Leave the running question?"
        description="It stops without a reveal and nobody scores on it. You can run it again later."
        confirmLabel="Back to lobby"
        onConfirm={async () => (await act("lobby", { action: "lobby" })) !== undefined}
      />
      <ConfirmDialog
        open={confirm === "reset"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Reset the game?"
        description="Every answer and score is wiped and the game goes back to the lobby. Questions stay. This can't be undone."
        confirmLabel={keepPlayers ? "Reset scores" : "Reset and remove players"}
        onConfirm={async () =>
          (await act("reset", { action: "reset", keepPlayers }, keepPlayers ? "Game reset. Players kept." : "Game reset. Players removed.")) !==
          undefined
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
