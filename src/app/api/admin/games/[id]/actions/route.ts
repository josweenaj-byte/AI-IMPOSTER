import { z } from "zod";

import { gameFromId, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import * as engine from "@/lib/game/engine";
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
  z.object({ action: z.literal("qualify"), count: z.union([z.literal(4), z.literal(5)]).optional() }),
  z.object({ action: z.literal("toggle_finalist"), playerId }),
  z.object({ action: z.literal("podium") }),
  z.object({ action: z.literal("lobby") }),
  z.object({ action: z.literal("reset"), keepPlayers: z.boolean().optional() }),
  z.object({ action: z.literal("kick"), playerId }),
]);

export const POST = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const a = await parseJson(req, action);
  switch (a.action) {
    case "start_round":
      await engine.startRound(g.id, a.round);
      break;
    case "start_question":
      await engine.startQuestion(g.id, a.questionId);
      break;
    case "next_question":
      await engine.startNextQuestion(g.id);
      break;
    case "stop_auto":
      await engine.stopAutoRun(g.id);
      break;
    case "reveal":
      await engine.reveal(g.id);
      break;
    case "skip":
      await engine.skipQuestion(g.id);
      break;
    case "show_leaderboard":
      await engine.showLeaderboard(g.id);
      break;
    case "qualify":
      await engine.qualify(g.id, a.count);
      break;
    case "toggle_finalist":
      return json({ ok: true, ...(await engine.toggleFinalist(g.id, a.playerId)) });
    case "podium":
      await engine.showPodium(g.id);
      break;
    case "lobby":
      await engine.returnToLobby(g.id);
      break;
    case "reset":
      await engine.resetGame(g.id, { keepPlayers: a.keepPlayers ?? false });
      break;
    case "kick":
      await engine.kickPlayer(g.id, a.playerId);
      break;
  }
  return json({ ok: true });
});
