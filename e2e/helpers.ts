import { randomInt } from "node:crypto";
import path from "node:path";

import { expect, request as playwrightRequest, type APIRequestContext, type APIResponse } from "@playwright/test";
import { config } from "dotenv";

/**
 * Shared helpers for the QA specs (full-game, routes, security, protection, a11y).
 *
 * The dev server these specs target (E2E_PORT=3101) runs against `.env.local`, so admin credentials
 * and the secrets the security spec scans for are read from that file into a private object. They
 * are never written into a committed file and never copied into process.env.
 */

export type ServerEnv = Record<string, string>;

let cachedEnv: ServerEnv | undefined;

/** The env the running server uses: `.env.local` (falls back to `.env.test` when there is none). */
export function serverEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const env: ServerEnv = {};
  const local = config({ path: path.resolve(process.cwd(), ".env.local"), processEnv: env, quiet: true });
  if (local.error) config({ path: path.resolve(process.cwd(), ".env.test"), processEnv: env, quiet: true });
  cachedEnv = env;
  return env;
}

export function adminCredentials(): { username: string; password: string } {
  const env = serverEnv();
  const username = env.ADMIN_USERNAME ?? "";
  const password = env.ADMIN_PASSWORD ?? "";
  expect(username && password, "ADMIN_USERNAME / ADMIN_PASSWORD must be set in .env.local").toBeTruthy();
  return { username, password };
}

/**
 * A made-up client IP for X-Forwarded-For (src/lib/http.ts clientIp honours it). Each spec uses its
 * own, so the login (10 / 10 min) and join (60 / min) limiters never count our traffic against
 * anyone else's, including a load test sharing the server.
 */
export function uniqueIp(): string {
  return `10.${randomInt(100, 250)}.${randomInt(0, 255)}.${randomInt(1, 254)}`;
}

export async function ok<T = unknown>(res: APIResponse): Promise<T> {
  expect(res.ok(), `${res.url()} -> ${res.status()} ${await res.text().catch(() => "")}`).toBeTruthy();
  return (await res.json()) as T;
}

/** A request context signed in as the host. */
export async function adminApi(baseURL: string, ip = uniqueIp()): Promise<APIRequestContext> {
  const api = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": ip } });
  await ok(await api.post("/api/admin/login", { data: adminCredentials() }));
  return api;
}

export type GameRef = { id: string; code: string; name: string };
export type QuestionRow = {
  id: string;
  round: number;
  type: "binary" | "pick_ai";
  position: number;
  prompt: string;
  correct_answer: "AI" | "HUMAN" | null;
  images: { id: string; position: number; is_ai: boolean }[];
};
export type Settings = {
  finalistCount?: 4 | 5;
  roundTimers?: Partial<Record<"1" | "2" | "3" | "4", number>>;
  roundPoints?: Partial<Record<"1" | "2" | "3" | "4", number>>;
  speedBonusMax?: Partial<Record<"1" | "2" | "3" | "4", number>>;
  finaleResetScores?: boolean;
  mirrorImagesToPlayers?: boolean;
  autoRevealOnTimeout?: boolean;
  autoAdvanceDelaySec?: number;
  fastAdvanceWhenAllAnswered?: boolean;
};

export async function demoGameId(api: APIRequestContext): Promise<string> {
  const { games } = await ok<{ games: { id: string; code: string }[] }>(await api.get("/api/admin/games"));
  const demo = games.find((g) => g.code === "DEMO01");
  expect(demo, "the seeded DEMO01 rehearsal game provides the questions (npm run seed)").toBeTruthy();
  return demo!.id;
}

export async function listQuestions(api: APIRequestContext, gameId: string): Promise<QuestionRow[]> {
  return (await ok<{ questions: QuestionRow[] }>(await api.get(`/api/admin/games/${gameId}/questions`))).questions;
}

/**
 * Creates a rehearsal game. With `copyDemo`, copies DEMO01's questions (read only) and, with
 * `perRound`, deletes extras so each round keeps that many questions (in play order).
 */
export async function createGame(
  api: APIRequestContext,
  opts: { name: string; copyDemo?: boolean; perRound?: Partial<Record<1 | 2 | 3 | 4, number>>; settings?: Settings },
): Promise<GameRef> {
  const { game } = await ok<{ game: GameRef }>(await api.post("/api/admin/games", { data: { name: opts.name, rehearsal: true } }));
  if (opts.copyDemo) {
    await ok(await api.post(`/api/admin/games/${game.id}/copy-questions`, { data: { fromGameId: await demoGameId(api) } }));
    if (opts.perRound) await trimQuestions(api, game.id, opts.perRound);
  }
  if (opts.settings) await ok(await api.patch(`/api/admin/games/${game.id}`, { data: { settings: opts.settings } }));
  return game;
}

export async function trimQuestions(api: APIRequestContext, gameId: string, perRound: Partial<Record<1 | 2 | 3 | 4, number>>) {
  const questions = await listQuestions(api, gameId);
  for (const round of [1, 2, 3, 4] as const) {
    const keep = perRound[round];
    if (keep === undefined) continue;
    for (const q of questions.filter((x) => x.round === round).slice(keep)) {
      await ok(await api.delete(`/api/admin/games/${gameId}/questions/${q.id}`));
    }
  }
}

export async function act(api: APIRequestContext, gameId: string, body: Record<string, unknown>) {
  return ok<{ ok: true }>(await api.post(`/api/admin/games/${gameId}/actions`, { data: body }));
}

export type AdminGame = {
  id: string;
  code: string;
  phase: string;
  current_round: number;
  active_question_id: string | null;
  active_correct_slot: string | null;
  active_options: { slot: string }[];
  question_ends_at: string | null;
  auto_run: boolean;
  timer_expired: boolean;
};

export async function adminGame(api: APIRequestContext, gameId: string): Promise<AdminGame> {
  return (await ok<{ game: AdminGame }>(await api.get(`/api/admin/games/${gameId}`))).game;
}

export type LeaderRow = { id: string; name: string; score: number; finale_score: number; correct_count: number; qualified: boolean };
export type PublicState = {
  phase: string;
  current_round: number;
  active_question_id: string | null;
  active_options: { slot: string }[];
  question_ends_at: string | null;
  reveal: { correctSlot: string; voteCounts: Record<string, number> } | null;
  auto_run: boolean;
  answered_count: number;
};

export async function gameState(api: APIRequestContext, code: string, token?: string) {
  return ok<{ public: PublicState; leaderboard: LeaderRow[]; me: Record<string, unknown> | null }>(
    await api.get(`/api/games/${code}/state`, token ? { headers: { authorization: `Bearer ${token}` } } : {}),
  );
}

export async function joinApi(api: APIRequestContext, code: string, name: string, avatar = "shell") {
  return ok<{ token: string; player: { id: string; name: string } }>(await api.post(`/api/games/${code}/join`, { data: { name, avatar } }));
}

export function answerApi(api: APIRequestContext, code: string, token: string, choice: string) {
  return api.post(`/api/games/${code}/answer`, { data: { choice }, headers: { authorization: `Bearer ${token}` } });
}

/** Deletes games created by a spec. Never touches DEMO01. */
export async function deleteGames(api: APIRequestContext | undefined, ids: string[]) {
  if (!api) return;
  for (const id of ids) {
    if (!id) continue;
    await api.delete(`/api/admin/games/${id}`).catch(() => undefined);
  }
}

/** The server clock (ms), so deadline checks never depend on this machine's clock. */
export async function serverNow(api: APIRequestContext): Promise<number> {
  return (await ok<{ now: number }>(await api.get("/api/time"))).now;
}
