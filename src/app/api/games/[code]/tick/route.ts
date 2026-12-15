import { type CodeParams } from "@/lib/api/guards";
import { normalizeGameCode } from "@/lib/game/codes";
import { tickByCode } from "@/lib/game/engine";
import { clientIp, handle, HttpError, json } from "@/lib/http";

/**
 * Anyone may tick: the server only advances when its own clock says a deadline passed. One round
 * trip when nothing is due (lockless check + the per-IP rate-limit hit in one statement); 120 per
 * minute per IP (429 TOO_MANY_TICKS) — generous, since a venue's phones share one NAT address.
 */
export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const code = normalizeGameCode((await ctx.params).code);
  if (!code) throw new HttpError(404, "GAME_NOT_FOUND", "No game with that code.");
  return json(await tickByCode(code, `tick:${clientIp(req)}`));
});
