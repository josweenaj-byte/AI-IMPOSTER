import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { gameFromCode, requirePlayer, type CodeParams } from "@/lib/api/guards";
import { getDb } from "@/lib/db/client";
import { player } from "@/lib/db/schema";
import { seal } from "@/lib/game/live";
import { handle, HttpError, json, parseJson } from "@/lib/http";

const body = z.object({ kind: z.enum(["public", "leaderboard", "me"]) });

/**
 * Seals (and renews) a player/stage live query. `me` needs the player's Bearer token and a player
 * row that still exists (kicked players get 401). Response is a bearer token: private, no-store.
 */
export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  const { kind } = await parseJson(req, body);
  if (kind === "me") {
    const playerId = await requirePlayer(req, g.id);
    const [row] = await getDb()
      .select({ id: player.id })
      .from(player)
      .where(and(eq(player.id, playerId), eq(player.game_id, g.id)));
    if (!row) throw new HttpError(401, "PLAYER_UNKNOWN", "You're no longer in this game. Join again.");
    return json(await seal("me", { gameId: g.id, playerId }));
  }
  return json(await seal(kind, { gameId: g.id }));
});
