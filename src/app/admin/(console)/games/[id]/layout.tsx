import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { GameConsole } from "@/components/admin/game-console";
import { isUuid } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { getEnv } from "@/lib/env";
import { adminGameQuery, runLive } from "@/lib/game/live";

type Props = { children: React.ReactNode; params: Promise<{ id: string }> };

async function loadGame(id: string) {
  if (!isUuid(id)) return null;
  const [row] = await runLive(adminGameQuery(id));
  return row ?? null;
}

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  await requireAdmin();
  const game = await loadGame((await params).id);
  return { title: game ? `${game.name} (${game.code})` : "Game" };
}

/**
 * One game's console. The server checks the session, loads the full admin row (404 for unknown
 * ids) and hands the client only the Realtime WebSocket URL — never a secret.
 */
export default async function GameLayout({ children, params }: Props) {
  await connection();
  await requireAdmin();
  const game = await loadGame((await params).id);
  if (!game) notFound();
  return (
    <GameConsole realtimeUrl={getEnv().realtimeUrl} initialGame={game}>
      {children}
    </GameConsole>
  );
}
