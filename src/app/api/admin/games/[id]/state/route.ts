import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { adminGameQuery, adminPresenceQuery, adminVotesQuery, leaderboardQuery, publicStateQuery, runLive } from "@/lib/game/live";
import { handle, json } from "@/lib/http";

/** Admin polling fallback: the same rows as the admin live queries. */
export const GET = handle(async (_req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const [pub, leaderboard, votes, game, presence] = await Promise.all([
    runLive(publicStateQuery(g.id)),
    runLive(leaderboardQuery(g.id)),
    runLive(adminVotesQuery(g.id)),
    runLive(adminGameQuery(g.id)),
    runLive(adminPresenceQuery(g.id)),
  ]);
  return json({ public: pub[0] ?? null, leaderboard, votes, game: game[0] ?? null, presence });
});
