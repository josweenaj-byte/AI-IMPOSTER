import { z } from "zod";

import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import * as engine from "@/lib/game/engine";
import { FINALIST_COUNT, PHASES } from "@/lib/game/types";
import { handle, json, parseJson } from "@/lib/http";

const round = z.number().int().min(1).max(4);
const playerId = z.uuid();

/** Every host action on a running game. Keep in sync with `AdminAction` in src/lib/client/api.ts. */
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start_round"), round }),
  z.object({ action: z.literal("start_question"), questionId: z.uuid() }),
  z.object({ action: z.literal("next_question") }),
  z.object({ action: z.literal("stop_auto") }),
  z.object({ action: z.literal("reveal") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("show_leaderboard") }),
  z.object({ action: z.literal("qualify"), count: z.literal(FINALIST_COUNT).optional() }),
  z.object({ action: z.literal("toggle_finalist"), playerId }),
  z.object({ action: z.literal("podium") }),
  z.object({ action: z.literal("lobby") }),
  z.object({ action: z.literal("reset"), keepPlayers: z.boolean().optional() }),
  z.object({ action: z.literal("kick"), playerId }),
]);

/**
 * Optional on every action: the phase and active question the host's console showed. Checked under
 * the game lock; a mismatch is 409 STALE_STATE and nothing happens.
 */
const expect = z.object({ phase: z.enum(PHASES), questionId: z.uuid().nullable() });
const body = action.and(z.object({ expect: expect.optional() }));

export const POST = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const a = await parseJson(req, body);
  const opts: engine.ActionOptions = { expect: a.expect };
  switch (a.action) {
    case "start_round":
      await engine.startRound(g.id, a.round, opts);
      break;
    case "start_question":
      await engine.startQuestion(g.id, a.questionId, opts);
      break;
    case "next_question":
      await engine.startNextQuestion(g.id, opts);
      break;
    case "stop_auto":
      await engine.stopAutoRun(g.id, opts);
      break;
    case "reveal":
      await engine.reveal(g.id, opts);
      break;
    case "skip":
      await engine.skipQuestion(g.id, opts);
      break;
    case "show_leaderboard":
      await engine.showLeaderboard(g.id, opts);
      break;
    case "qualify":
      await engine.qualify(g.id, a.count, opts);
      break;
    case "toggle_finalist":
      return json({ ok: true, ...(await engine.toggleFinalist(g.id, a.playerId, opts)) });
    case "podium":
      await engine.showPodium(g.id, opts);
      break;
    case "lobby":
      await engine.returnToLobby(g.id, opts);
      break;
    case "reset":
      await engine.resetGame(g.id, { keepPlayers: a.keepPlayers ?? false, ...opts });
      break;
    case "kick":
      await engine.kickPlayer(g.id, a.playerId, opts);
      break;
  }
  return json({ ok: true });
});
