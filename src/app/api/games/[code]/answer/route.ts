import { z } from "zod";

import { gameFromCode, requirePlayer, type CodeParams } from "@/lib/api/guards";
import { submitAnswer } from "@/lib/game/engine";
import { handle, json, parseJson } from "@/lib/http";

import { canonicalPicks } from "@/lib/game/rules";

/**
 * "AI" or "HUMAN" for a single image; for several images, the set of slots tapped as AI in any
 * order ("CA", or "" for none of them), stored sorted ("AC").
 */
const body = z.object({
  choice: z
    .string()
    .max(5)
    .refine((c) => c === "AI" || c === "HUMAN" || canonicalPicks(c) !== null, "Not a valid answer.")
    .transform((c) => (c === "AI" || c === "HUMAN" ? c : canonicalPicks(c)!)),
});

/** First answer locks. Response time is measured by the database clock, not the phone. */
export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const g = await gameFromCode((await ctx.params).code);
  const playerId = await requirePlayer(req, g.id);
  const { choice } = await parseJson(req, body);
  const result = await submitAnswer(g.id, playerId, choice);
  return json({ answer: { choice: result.choice, responseMs: result.responseMs, duplicate: result.duplicate } });
});
