import { z } from "zod";

import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { deleteGame, updateGame, updateSettings } from "@/lib/game/engine";
import { adminGameQuery, runLive } from "@/lib/game/live";
import { FINALIST_COUNT } from "@/lib/game/types";
import { handle, json, parseJson } from "@/lib/http";

const perRound = z.object({ "1": z.number(), "2": z.number(), "3": z.number(), "4": z.number() }).partial();
const settingsBody = z
  .object({
    finalistCount: z.literal(FINALIST_COUNT),
    roundTimers: perRound,
    roundPoints: perRound,
    speedBonusMax: perRound,
    finaleResetScores: z.boolean(),
    mirrorImagesToPlayers: z.boolean(),
    autoRevealOnTimeout: z.boolean(),
    autoAdvanceDelaySec: z.number(),
    fastAdvanceWhenAllAnswered: z.boolean(),
  })
  .partial()
  .strict();

const patchBody = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    rehearsal: z.boolean().optional(),
    settings: settingsBody.optional(),
  })
  .strict();

/** The full admin view of one game (includes the correct slot). */
export const GET = handle(async (_req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const [row] = await runLive(adminGameQuery(g.id));
  return json({ game: row });
});

/** Rename, flag as rehearsal, and/or change settings (merged and clamped). */
export const PATCH = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const input = await parseJson(req, patchBody);
  if (input.name !== undefined || input.rehearsal !== undefined) await updateGame(g.id, input);
  const settings = input.settings ? await updateSettings(g.id, input.settings) : undefined;
  const [row] = await runLive(adminGameQuery(g.id));
  return json({ game: row, settings });
});

export const DELETE = handle(async (_req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  await deleteGame(g.id);
  return json({ ok: true });
});
