import { z } from "zod";

import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { seal } from "@/lib/game/live";
import { handle, json, parseJson } from "@/lib/http";

const body = z.object({ kind: z.enum(["public", "leaderboard", "votes", "game", "questions", "presence"]) });

/** Seals (and renews) an admin live query. Response is a bearer token: private, no-store. */
export const POST = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const { kind } = await parseJson(req, body);
  return json(await seal(kind, { gameId: g.id }));
});
