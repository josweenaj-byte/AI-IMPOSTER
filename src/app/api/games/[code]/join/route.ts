import { z } from "zod";

import { bearer } from "@/lib/auth/player";
import { normalizeGameCode } from "@/lib/game/codes";
import { joinGame } from "@/lib/game/engine";
import { clientIp, handle, HttpError, json, parseJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import type { CodeParams } from "@/lib/api/guards";

const body = z.object({
  name: z.string().max(64).optional(),
  avatar: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/, "Pick an avatar.")
    .optional(),
  /** Optional: the token kept from an earlier join (also accepted as a Bearer header). */
  token: z.string().max(2048).optional(),
});

/**
 * Join or rejoin. 60 joins per minute per IP: a venue's phones often share one public IP, so the
 * limit only stops scripted floods.
 */
export const POST = handle(async (req: Request, ctx: CodeParams) => {
  const code = normalizeGameCode((await ctx.params).code);
  if (!code) throw new HttpError(404, "GAME_NOT_FOUND", "No game with that code.");
  if (!(await rateLimit(`join:${clientIp(req)}`, 60, 60))) {
    throw new HttpError(429, "TOO_MANY_JOINS", "Too many joins from this network. Wait a minute.");
  }
  const input = await parseJson(req, body);
  const result = await joinGame({ code, name: input.name, avatar: input.avatar, token: input.token ?? bearer(req) });
  const p = result.player;
  return json({
    token: result.token,
    gameId: result.gameId,
    rejoined: result.rejoined,
    player: { id: p.id, name: p.name, avatar: p.avatar },
  });
});
