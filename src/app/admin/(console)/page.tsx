import type { Metadata } from "next";
import { connection } from "next/server";
import { GamesView } from "@/components/admin/games-view";
import { requireAdmin } from "@/lib/auth/admin";
import type { GameSummary } from "@/lib/client/api";
import { listGames } from "@/lib/game/engine";

export const metadata: Metadata = { title: "Games" };

const requestTime = () => Date.now();

/** /admin: the games list, rendered with data on the server, kept fresh on the client. */
export default async function GamesPage() {
  await connection();
  await requireAdmin();
  const rows = await listGames();
  const games: GameSummary[] = rows.map((g) => ({
    ...g,
    phase: g.phase as GameSummary["phase"],
    created_at: new Date(g.created_at).toISOString(),
  }));
  return <GamesView initial={games} now={requestTime()} />;
}
