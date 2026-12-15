import { gameFromCode, type CodeParams } from "@/lib/api/guards";
import { playerFromRequest } from "@/lib/auth/player";
import { leaderboardQuery, meQuery, publicStateQuery, runLive } from "@/lib/game/live";
import { handle, json } from "@/lib/http";

/**
 * Polling fallback and first paint: exactly the rows of the public / leaderboard / me live queries.
 * `me` is null without a valid token, or when the player was kicked.
 */
export const GET = handle(async (req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  const claim = await playerFromRequest(req, g.id);
  const [pub, leaderboard, me] = await Promise.all([
    runLive(publicStateQuery(g.id)),
    runLive(leaderboardQuery(g.id)),
    claim ? runLive(meQuery(g.id, claim.playerId)) : Promise.resolve([]),
  ]);
  return json({ public: pub[0] ?? null, leaderboard, me: me[0] ?? null });
});
