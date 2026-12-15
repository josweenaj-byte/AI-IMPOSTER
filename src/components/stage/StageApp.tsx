"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useGameLive } from "@/hooks/useGameLive";
import type { LeaderboardRow, PublicStateRow } from "@/lib/game/types";
import { LeaderboardScene, type BoardSnapshot } from "./leaderboard-scene";
import { LobbyScene } from "./lobby-scene";
import { PodiumScene } from "./podium-scene";
import { QualificationScene } from "./qualification-scene";
import { QuestionScene } from "./question-scene";
import { StageChrome } from "./stage-chrome";
import { StageCanvas, StageEyebrow, type StageGround } from "./stage-kit";

/**
 * The projector app: one live subscription, one 16:9 canvas, one scene at a time.
 *
 * Scenes cross-fade (the outgoing one fades out while the incoming one plays its own entrance).
 * QUESTION and REVEAL share a scene key, so the reveal happens on the very images people were
 * looking at instead of cutting to a new screen.
 *
 * Image protection on the stage: right-click, selection, drag, copy and print are blocked here
 * (and [data-screen-guard] in globals.css hides the page when printing). ScreenGuard's
 * blur-on-focus-loss is deliberately not used: the host drives /admin in another window while
 * this one sits on the projector, so it would pause the stage every time the host clicked.
 */
export function StageApp({
  code,
  joinUrl,
  joinHost,
  qrSvg,
  initial,
}: {
  code: string;
  joinUrl: string;
  joinHost: string;
  qrSvg: string;
  initial: { state: PublicStateRow | null; leaderboard: LeaderboardRow[] };
}) {
  const { state, leaderboard, status, loaded } = useGameLive({ code, role: "stage", initial });
  const reduce = useReducedMotion() ?? false;
  const [boardSnapshot, setBoardSnapshot] = useState<BoardSnapshot>(() => new Map());

  useStageGuard();

  const phase = state?.phase;
  const finale = state?.current_round === 4 && (phase === "QUESTION" || phase === "REVEAL");
  const ground: StageGround = finale || phase === "FINALE_PODIUM" ? "ink" : "light";

  let sceneKey = "loading";
  let scene: React.ReactNode = <LoadingScene missing={loaded && !state} />;
  if (state) {
    switch (state.phase) {
      case "LOBBY":
        sceneKey = "lobby";
        scene = <LobbyScene state={state} players={leaderboard} joinUrl={joinUrl} joinHost={joinHost} qrSvg={qrSvg} reduce={reduce} />;
        break;
      case "QUESTION":
      case "REVEAL": {
        const started = state.question_started_at ? new Date(state.question_started_at).getTime() : 0;
        sceneKey = `q:${state.active_question_id}:${started}`;
        scene = <QuestionScene code={code} state={state} joinHost={joinHost} reduce={reduce} />;
        break;
      }
      case "LEADERBOARD":
        sceneKey = "board";
        scene = (
          <LeaderboardScene
            state={state}
            rows={leaderboard}
            previous={boardSnapshot}
            onLeave={setBoardSnapshot}
            reduce={reduce}
          />
        );
        break;
      case "QUALIFICATION":
        sceneKey = "qualification";
        scene = <QualificationScene state={state} rows={leaderboard} reduce={reduce} />;
        break;
      case "FINALE_PODIUM":
        sceneKey = "podium";
        scene = <PodiumScene rows={leaderboard} reduce={reduce} />;
        break;
    }
  }

  return (
    <div data-screen-guard="" className="contents">
      <StageCanvas ground={ground}>
        <AnimatePresence initial={false}>
          <motion.div
            key={sceneKey}
            className="absolute inset-0"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0.2 : 0.35, ease: [0.23, 1, 0.32, 1] } }}
          >
            {scene}
          </motion.div>
        </AnimatePresence>
        <StageChrome.Status status={status} ground={ground} />
      </StageCanvas>
      <StageChrome.Fullscreen />
    </div>
  );
}

/** Blocks the casual copy paths on the stage (see the note on StageApp). */
function useStageGuard() {
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    const types = ["contextmenu", "selectstart", "dragstart", "copy", "cut"] as const;
    types.forEach((t) => document.addEventListener(t, block, { capture: true }));
    return () => types.forEach((t) => document.removeEventListener(t, block, { capture: true }));
  }, []);
}

function LoadingScene({ missing }: { missing: boolean }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-10 text-center">
      <StageEyebrow>AI Imposter · BeachHack&apos;27</StageEyebrow>
      <p className="text-[96px] font-light leading-none tracking-[-0.05em] text-ink">
        {missing ? "This game was removed" : "Getting the stage ready"}
      </p>
      {!missing && (
        <span aria-hidden className="flex gap-3">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-4 bg-blue motion-safe:animate-breathe"
              style={{ animationDelay: `${i * 180}ms` }}
            />
          ))}
        </span>
      )}
    </div>
  );
}
