import { gameFromCode, requirePlayer, type CodeParams } from "@/lib/api/guards";
import { heartbeat } from "@/lib/game/engine";
import { handle, json } from "@/lib/http";

export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  const playerId = await requirePlayer(req, g.id);
  await heartbeat(g.id, playerId);
  return json({ ok: true });
});
