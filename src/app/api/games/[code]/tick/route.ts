import { gameFromCode, type CodeParams } from "@/lib/api/guards";
import { tick } from "@/lib/game/engine";
import { handle, json } from "@/lib/http";

/** Anyone may tick: the server only advances when its own clock says a deadline passed. */
export const POST = handle(async (_req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  return json(await tick(g.id));
});
