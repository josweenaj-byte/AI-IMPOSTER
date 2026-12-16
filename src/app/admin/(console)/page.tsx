import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SetupView } from "@/components/admin/setup-view";
import { requireAdmin } from "@/lib/auth/admin";
import { listGames } from "@/lib/game/engine";
import { mainGameOf } from "@/lib/game/rules";

export const metadata: Metadata = { title: "Set up the game" };

/**
 * /admin: the console runs one game. With a game, go straight to its console; with none, the one
 * card that sets it up.
 */
export default async function AdminHome() {
  await connection();
  await requireAdmin();
  const game = mainGameOf(await listGames());
  if (game) redirect(`/admin/games/${game.id}`);
  return <SetupView />;
}
