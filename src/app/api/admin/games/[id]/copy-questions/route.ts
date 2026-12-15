import { z } from "zod";

import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { copyQuestions } from "@/lib/game/engine";
import { handle, json, parseJson } from "@/lib/http";

const body = z.object({ fromGameId: z.uuid() });

export const POST = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const { fromGameId } = await parseJson(req, body);
  return json(await copyQuestions(g.id, fromGameId));
});
