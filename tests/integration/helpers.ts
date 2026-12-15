import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";

import { getDb } from "@/lib/db/client";
import { answer, game, player, playerPresence } from "@/lib/db/schema";
import * as engine from "@/lib/game/engine";

export const created = new Set<string>();

let colorSeed = 1;
export async function tinyImage(): Promise<Buffer> {
  const c = colorSeed++;
  return sharp({
    create: { width: 12, height: 9, channels: 3, background: { r: (c * 53) % 256, g: (c * 97) % 256, b: (c * 151) % 256 } },
  })
    .png()
    .toBuffer();
}

/** A game with `counts[r]` questions in round r. Binary answers alternate AI/HUMAN; pick AI index rotates. */
export async function makeGame(counts: Partial<Record<1 | 2 | 3 | 4, number>>, settings?: Record<string, unknown>) {
  const g = await engine.createGame({ name: `itest ${Date.now()}`, rehearsal: true });
  created.add(g.id);
  if (settings) await engine.updateSettings(g.id, settings);
  for (const round of [1, 2, 3, 4] as const) {
    for (let i = 0; i < (counts[round] ?? 0); i++) {
      const n = round === 2 ? 2 : round === 3 ? 4 : 1;
      const files = await Promise.all(Array.from({ length: n }, () => tinyImage()));
      await engine.createQuestion(
        g.id,
        n === 1 ? { round, correctAnswer: i % 2 === 0 ? "AI" : "HUMAN", explanation: `why ${round}.${i}` } : { round, aiIndex: i % n, explanation: `why ${round}.${i}` },
        files,
      );
    }
  }
  return (await engine.getGameById(g.id))!;
}

export async function join(code: string, name: string, token?: string) {
  return engine.joinGame({ code, name, avatar: "sunny", token });
}

export async function gameRow(id: string) {
  return (await engine.getGameById(id))!;
}

/** Moves the running question's deadline into the past (by the DB clock). */
export async function expireQuestion(id: string, msAgo = 2_000) {
  await getDb().execute(sql`UPDATE game SET question_ends_at = now() - make_interval(secs => ${msAgo / 1000}::float8) WHERE id = ${id}`);
}

export async function expireAutoNext(id: string) {
  await getDb().execute(sql`UPDATE game SET auto_next_at = now() - interval '1 second' WHERE id = ${id}`);
}

export async function players(gameId: string) {
  return getDb().select().from(player).where(eq(player.game_id, gameId));
}

export async function answersFor(gameId: string) {
  return getDb().select().from(answer).where(eq(answer.game_id, gameId));
}

export async function markSeen(playerIds: string[], msAgo: number) {
  if (!playerIds.length) return;
  await getDb()
    .update(playerPresence)
    .set({ last_seen_at: sql`now() - make_interval(secs => ${msAgo / 1000}::float8)` })
    .where(inArray(playerPresence.player_id, playerIds));
}

/** The answer that is right for the running question (tests are privileged). */
export async function correctSlot(id: string): Promise<string> {
  return (await gameRow(id)).active_correct_slot!;
}
export async function wrongSlot(id: string): Promise<string> {
  const g = await gameRow(id);
  return g.active_options.map((o) => o.slot).find((s) => s !== g.active_correct_slot)!;
}

export async function cleanup() {
  if (created.size) await getDb().delete(game).where(inArray(game.id, [...created]));
  created.clear();
}

export const FORBIDDEN_KEYS = ["correct_answer", "is_ai", "active_correct_slot", "active_slot_images", "imageId", "bytes"];

/** Asserts a JSON payload carries no private key and none of the given secret values. */
export function scanForLeaks(payload: unknown, secrets: string[] = []): string[] {
  const text = JSON.stringify(payload);
  const found: string[] = [];
  for (const k of FORBIDDEN_KEYS) if (text.includes(`"${k}"`)) found.push(`key:${k}`);
  for (const s of secrets) if (s && text.includes(s)) found.push(`value:${s}`);
  return found;
}
