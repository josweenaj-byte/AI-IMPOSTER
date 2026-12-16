"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ScreenGuard } from "@/components/protect";
import { useGameLive } from "@/hooks/useGameLive";
import { usePhoneGameMode } from "@/hooks/usePhoneGameMode";
import { usePlayerSession } from "@/hooks/usePlayerSession";
import type { JoinResponse } from "@/lib/client/api";
import type { LeaderboardRow, PublicStateRow, Slot } from "@/lib/game/types";
import { JoinScreen } from "./JoinScreen";
import { LeaderboardScreen } from "./LeaderboardScreen";
import { LobbyScreen } from "./LobbyScreen";
import { PlayerBar } from "./PlayerBar";
import { PodiumScreen } from "./PodiumScreen";
import { QualificationScreen } from "./QualificationScreen";
import { QuestionScreen } from "./QuestionScreen";
import { RevealScreen } from "./RevealScreen";
import { FinishedScreen, GoneScreen, LoadingScreen } from "./StatusScreens";

/**
 * The player's phone, start to finish. Data comes from useGameLive (Realtime, with polling as the
 * fallback); the token lives in usePlayerSession (localStorage, or sessionStorage with ?slot=N), so
 * a reload mid-question comes straight back to the same player and their locked answer.
 */
export function PlayerApp({
  code,
  initialState,
  initialLeaderboard,
}: {
  code: string;
  initialState: PublicStateRow | null;
  initialLeaderboard: LeaderboardRow[];
}) {
  const session = usePlayerSession(code);
  const live = useGameLive({
    code,
    role: "player",
    token: session.token,
    initial: { state: initialState, leaderboard: initialLeaderboard },
  });
  // The profile from a join in this tab, shown until the live `me` row lands (no flash of loading).
  const [joined, setJoined] = useState<{ token: string; player: JoinResponse["player"] } | null>(null);
  // The last answer the server accepted from this phone: the reveal falls back to it if the live
  // `me` row is a beat behind (an answer in the last second), so it never says "Missed".
  const [lastPick, setLastPick] = useState<{ qid: string; choice: string } | null>(null);
  const onAnswered = useCallback((qid: string, choice: string) => setLastPick({ qid, choice }), []);

  const { setToken, clear } = session;
  const onJoined = useCallback(
    (res: JoinResponse) => {
      setJoined({ token: res.token, player: res.player });
      setToken(res.token);
    },
    [setToken],
  );

  const { state, me, leaderboard, status, now } = live;
  const profile = me
    ? { id: me.id, name: me.name, avatar: me.avatar }
    : joined && joined.token === session.token
      ? joined.player
      : null;

  let screenKey: string;
  let body: React.ReactNode;
  let inGame = false;

  if (!session.ready || !state) {
    screenKey = "loading";
    body = <LoadingScreen />;
  } else if (live.playerGone) {
    screenKey = "gone";
    body = <GoneScreen code={code} onRejoin={clear} />;
  } else if (!session.token) {
    if (state.phase === "FINALE_PODIUM") {
      screenKey = "finished";
      body = <FinishedScreen code={code} name={state.name} />;
    } else {
      screenKey = "join";
      body = <JoinScreen code={code} gameName={state.name} playerCount={state.player_count} onJoined={onJoined} />;
    }
  } else if (!profile) {
    screenKey = "loading";
    body = <LoadingScreen />;
  } else {
    inGame = true;
    const qid = state.active_question_id ?? "none";
    const finale = state.current_round === 4;
    const spectator = finale && !(me?.qualified ?? false);
    switch (state.phase) {
      case "LOBBY":
        screenKey = "lobby";
        body = (
          <LobbyScreen
            avatar={profile.avatar}
            playerCount={state.player_count}
            players={leaderboard}
            meId={profile.id}
            finalistCount={state.public_settings?.finalistCount ?? 5}
          />
        );
        break;
      case "QUESTION":
        screenKey = `question:${qid}`;
        body = (
          <QuestionScreen
            code={code}
            state={state}
            me={me}
            token={session.token}
            now={now}
            watermark={profile.name}
            spectator={spectator}
            onAnswered={onAnswered}
          />
        );
        break;
      case "REVEAL":
        screenKey = `reveal:${qid}`;
        body = (
          <RevealScreen code={code} state={state} me={me} localPick={lastPick} spectator={spectator} watermark={profile.name} />
        );
        break;
      case "LEADERBOARD":
        screenKey = "leaderboard";
        body = <LeaderboardScreen state={state} board={leaderboard} meId={profile.id} />;
        break;
      case "QUALIFICATION":
        screenKey = `qualification:${me?.qualified ? "in" : "out"}`;
        body = <QualificationScreen board={leaderboard} meId={profile.id} qualified={me?.qualified ?? false} gameId={state.id} />;
        break;
      case "FINALE_PODIUM":
        screenKey = "podium";
        body = <PodiumScreen board={leaderboard} meId={profile.id} gameId={state.id} />;
        break;
    }
  }

  // A new phase opens at its top: without this the lobby, a question or the standings opened
  // part-way down whenever the screen before had been scrolled (e.g. down to the Join button).
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [screenKey]);
  usePhoneGameMode(inGame);

  const myRow = profile ? leaderboard.find((p) => p.id === profile.id) : undefined;
  const score = myRow?.display_score ?? me?.score ?? (profile ? 0 : null);

  return (
    <ScreenGuard watermark={inGame ? profile?.name : undefined}>
      {/* The guard wraps children in a plain block, so the full-height column starts here. */}
      <div className="flex min-h-dvh flex-col">
      {inGame && profile && <PlayerBar name={profile.name} avatar={profile.avatar} score={score} status={status} code={code} />}
      <main className="flex flex-1 flex-col">
        <AnimatePresence mode="wait" initial={false}>
          {inGame ? (
            <div
              key={screenKey}
              className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-5 [@media(max-height:640px)]:px-4 [@media(max-height:640px)]:pb-[max(1rem,env(safe-area-inset-bottom))] [@media(max-height:640px)]:pt-3.5"
            >
              {body}
            </div>
          ) : (
            <div key={screenKey} className="flex flex-1 flex-col">
              {body}
            </div>
          )}
        </AnimatePresence>
      </main>
      </div>
    </ScreenGuard>
  );
}
