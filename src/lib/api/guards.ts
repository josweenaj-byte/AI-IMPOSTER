import "server-only";

import { z } from "zod";

import { playerFromRequest } from "../auth/player";
import type { Game } from "../db/schema";
import { getGameByCode, getGameById } from "../game/engine";
import { normalizeGameCode } from "../game/codes";
import { HttpError } from "../http";

export type CodeParams = { params: Promise<{ code: string }> };
export type IdParams = { params: Promise<{ id: string }> };

const uuid = z.uuid();

export function isUuid(value: string): boolean {
  return uuid.safeParse(value).success;
}

/** The game for a `[code]` route segment, or 404. */
export async function gameFromCode(rawCode: string): Promise<Game> {
  const code = normalizeGameCode(rawCode);
  const g = code ? await getGameByCode(code) : null;
  if (!g) throw new HttpError(404, "GAME_NOT_FOUND", "No game with that code.");
  return g;
}

/** The game for an admin `[id]` route segment, or 404. Call requireAdmin() first. */
export async function gameFromId(id: string): Promise<Game> {
  const g = isUuid(id) ? await getGameById(id) : null;
  if (!g) throw new HttpError(404, "GAME_NOT_FOUND", "That game doesn't exist.");
  return g;
}

/** The player id from `Authorization: Bearer <token>` for this game, or 401. */
export async function requirePlayer(req: Request, gameId: string): Promise<string> {
  const claim = await playerFromRequest(req, gameId);
  if (!claim) throw new HttpError(401, "PLAYER_TOKEN_INVALID", "Join the game first.");
  return claim.playerId;
}

export async function readJsonOrEmpty(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "The request body must be JSON.");
  }
}

export function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, "INVALID_INPUT", result.error.issues[0]?.message ?? "Invalid input.");
  return result.data;
}
