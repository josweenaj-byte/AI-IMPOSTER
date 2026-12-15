import "server-only";

import { jwtVerify, SignJWT } from "jose";

import { getEnv } from "../env";

/**
 * A player's proof of identity inside one game. Kept by the browser (localStorage) and sent as
 * `Authorization: Bearer <token>`. The player row must still exist: kicking a player deletes it,
 * which invalidates the token (callers check the row).
 */
export async function signPlayerToken({ gameId, playerId }: { gameId: string; playerId: string }): Promise<string> {
  return new SignJWT({ gid: gameId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(playerId)
    .setIssuedAt()
    .setExpirationTime("2d")
    .sign(getEnv().playerTokenSecret);
}

export async function verifyPlayerToken(token: string | null | undefined, gameId: string): Promise<{ playerId: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getEnv().playerTokenSecret, { algorithms: ["HS256"] });
    if (payload.gid !== gameId || typeof payload.sub !== "string") return null;
    return { playerId: payload.sub };
  } catch {
    return null;
  }
}

export function bearer(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  return header.slice(7).trim() || null;
}

export async function playerFromRequest(req: Request, gameId: string): Promise<{ playerId: string } | null> {
  return verifyPlayerToken(bearer(req), gameId);
}
