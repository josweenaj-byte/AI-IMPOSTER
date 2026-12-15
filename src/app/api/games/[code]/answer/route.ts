import { z } from "zod";

import { gameFromCode, requirePlayer, type CodeParams } from "@/lib/api/guards";
import { submitAnswer } from "@/lib/game/engine";
import { handle, json, parseJson } from "@/lib/http";

const body = z.object({ choice: z.enum(["A", "B", "C", "D", "AI", "HUMAN"]) });

/** First answer locks. Response time is measured by the database clock, not the phone. */
export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  const playerId = await requirePlayer(req, g.id);
  const { choice } = await parseJson(req, body);
  const result = await submitAnswer(g.id, playerId, choice);
  return json({ answer: { choice: result.choice, responseMs: result.responseMs, duplicate: result.duplicate } });
});
