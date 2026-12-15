import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RealtimeRoot } from "@/components/live/RealtimeRoot";
import { PlayerApp } from "@/components/player/PlayerApp";
import { getEnv } from "@/lib/env";
import { normalizeGameCode } from "@/lib/game/codes";
import { getGameByCode } from "@/lib/game/engine";
import { leaderboardQuery, publicStateQuery, runLive } from "@/lib/game/live";

export const metadata: Metadata = { title: "Play" };

/**
 * /play/CODE: the player's phone. The server checks the code, renders the public state once (no
 * answer data: it's the same sealed public query the phones subscribe to), and hands the Realtime
 * URL (not the secret) to the client. An unknown code is a real 404, rendered by ./not-found.tsx
 * as a friendly dead end with the way back.
 */
export default async function PlayPage(props: PageProps<"/play/[code]">) {
  const { code: raw } = await props.params;
  const code = normalizeGameCode(raw);
  const game = code ? await getGameByCode(code) : null;
  if (!code || !game) notFound();

  const [publicRows, leaderboard] = await Promise.all([runLive(publicStateQuery(game.id)), runLive(leaderboardQuery(game.id))]);

  return (
    <RealtimeRoot url={getEnv().realtimeUrl}>
      <PlayerApp code={code} initialState={publicRows[0] ?? null} initialLeaderboard={leaderboard} />
    </RealtimeRoot>
  );
}
