import "server-only";

import { createRealtime, rawSql, type RawSqlQuery, type SealedLiveQuery } from "@neon/realtime/server";

import { getPool } from "../db/client";
import { getEnv } from "../env";
import type {
  AdminGameRow,
  AdminQuestionRow,
  LeaderboardRow,
  LiveKind,
  MeRow,
  PresenceRow,
  PublicStateRow,
  VoteRow,
} from "./types";

/**
 * Live queries. Each one is defined once as SQL + parameters and used three ways, so the rows are
 * identical everywhere:
 *   1. sealed for Neon Realtime (`seal`),
 *   2. executed on the server for polling / SSR (`runLive`, plain `pg` with its default parsers,
 *      which are the same parsers the Realtime browser client uses),
 *   3. asserted on in tests.
 *
 * Rules (Realtime): read-only, deterministic (no now()/random), every table has a primary key.
 * Privacy: the public/leaderboard/me queries never select `active_correct_slot`,
 * `active_slot_images`, `question.correct_answer` or `question_image.is_ai`.
 */

export type LiveDef<Row> = { sql: string; params: string[]; __row?: Row };

const PLAYER_COLUMNS = `p.id, p.name, p.avatar, p.score, p.finale_score, p.correct_count, p.total_answered,
  p.streak, p.total_response_ms, p.qualified, p.joined_at`;

const PUBLIC_COLUMNS = `g.id, g.code, g.name, g.rehearsal, g.phase, g.current_round, g.active_question_id,
  g.active_type, g.active_prompt, g.active_options, g.question_started_at, g.question_ends_at,
  g.question_duration_sec, g.timer_expired, g.auto_run, g.auto_next_at, g.reveal, g.progress,
  jsonb_build_object(
    'finalistCount', COALESCE((g.settings->>'finalistCount')::int, 5),
    'finaleResetScores', COALESCE((g.settings->>'finaleResetScores')::boolean, false),
    'mirrorImagesToPlayers', COALESCE((g.settings->>'mirrorImagesToPlayers')::boolean, false)
  ) AS public_settings,
  g.answered_count, g.eligible_count, g.player_count, g.version`;

/**
 * The game row ONLY: no joins, no subqueries. The counters are kept on the row by the engine, so an
 * answer is one exact row patch for Realtime instead of a partial refresh of a correlated count
 * (which made later commits, e.g. QUESTION→REVEAL, wait behind the refresh).
 */
export function publicStateQuery(gameId: string): LiveDef<PublicStateRow> {
  return { sql: `SELECT ${PUBLIC_COLUMNS} FROM game g WHERE g.id = $1`, params: [gameId] };
}

export function leaderboardQuery(gameId: string): LiveDef<LeaderboardRow> {
  return {
    sql: `SELECT ${PLAYER_COLUMNS} FROM player p WHERE p.game_id = $1
          ORDER BY p.score DESC, p.correct_count DESC, p.joined_at ASC, p.id ASC`,
    params: [gameId],
  };
}

/** One player's row plus their answer to the running question (`is_correct` is null until reveal). */
export function meQuery(gameId: string, playerId: string): LiveDef<MeRow> {
  return {
    sql: `SELECT ${PLAYER_COLUMNS},
            a.choice AS answer_choice,
            a.is_correct AS answer_is_correct,
            CASE WHEN a.is_correct IS NULL THEN NULL ELSE a.points END AS answer_points,
            a.question_id AS answer_question_id
          FROM player p
          JOIN game g ON g.id = p.game_id
          LEFT JOIN answer a ON a.player_id = p.id AND a.question_id = g.active_question_id
          WHERE p.id = $1 AND p.game_id = $2`,
    params: [playerId, gameId],
  };
}

/** ADMIN ONLY: live vote split for the running question. */
export function adminVotesQuery(gameId: string): LiveDef<VoteRow> {
  return {
    sql: `SELECT a.choice, count(*)::int AS votes
          FROM answer a JOIN game g ON g.id = a.game_id AND a.question_id = g.active_question_id
          WHERE g.id = $1
          GROUP BY a.choice ORDER BY a.choice`,
    params: [gameId],
  };
}

/** ADMIN ONLY: the full game row, including the correct slot. */
export function adminGameQuery(gameId: string): LiveDef<AdminGameRow> {
  return {
    sql: `SELECT ${PUBLIC_COLUMNS}, g.active_correct_slot, g.auto_finish_phase, g.completed_question_ids,
            g.settings, g.created_at
          FROM game g WHERE g.id = $1`,
    params: [gameId],
  };
}

/** ADMIN ONLY: the question bank with image metadata (never the bytes). */
export function adminQuestionsQuery(gameId: string): LiveDef<AdminQuestionRow> {
  return {
    sql: `SELECT q.id, q.round, q.type, q.position, q.prompt, q.explanation, q.correct_answer,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'position', i.position, 'is_ai', i.is_ai,
                        'width', i.width, 'height', i.height) ORDER BY i.position, i.id)
                      FROM question_image i WHERE i.question_id = q.id), '[]'::jsonb) AS images
          FROM question q WHERE q.game_id = $1
          ORDER BY q.round, q.position, q.created_at, q.id`,
    params: [gameId],
  };
}

/** ADMIN ONLY: last heartbeat per player. */
export function adminPresenceQuery(gameId: string): LiveDef<PresenceRow> {
  return {
    sql: `SELECT pp.player_id, pp.last_seen_at FROM player_presence pp WHERE pp.game_id = $1 ORDER BY pp.player_id`,
    params: [gameId],
  };
}

export type LiveRowMap = {
  public: PublicStateRow;
  leaderboard: LeaderboardRow;
  me: MeRow;
  votes: VoteRow;
  game: AdminGameRow;
  questions: AdminQuestionRow;
  presence: PresenceRow;
};

export type LiveIds = { gameId: string; playerId?: string };

export function liveDef<K extends LiveKind>(kind: K, ids: LiveIds): LiveDef<LiveRowMap[K]> {
  const { gameId, playerId } = ids;
  switch (kind) {
    case "public":
      return publicStateQuery(gameId) as LiveDef<LiveRowMap[K]>;
    case "leaderboard":
      return leaderboardQuery(gameId) as LiveDef<LiveRowMap[K]>;
    case "me":
      if (!playerId) throw new Error("meQuery needs a playerId");
      return meQuery(gameId, playerId) as LiveDef<LiveRowMap[K]>;
    case "votes":
      return adminVotesQuery(gameId) as LiveDef<LiveRowMap[K]>;
    case "game":
      return adminGameQuery(gameId) as LiveDef<LiveRowMap[K]>;
    case "questions":
      return adminQuestionsQuery(gameId) as LiveDef<LiveRowMap[K]>;
    case "presence":
      return adminPresenceQuery(gameId) as LiveDef<LiveRowMap[K]>;
    default:
      throw new Error(`Unknown live query ${String(kind)}`);
  }
}

export function toRawSql<Row>(def: LiveDef<Row>): RawSqlQuery<Row> {
  return rawSql<Row>(def.sql, def.params);
}

/** Runs a live query on the server with the same row shape the Realtime client produces. */
export async function runLive<Row>(def: LiveDef<Row>): Promise<Row[]> {
  const result = await getPool().query(def.sql, def.params);
  return result.rows as Row[];
}

let realtime: ReturnType<typeof createRealtime> | undefined;
function getRealtime() {
  if (realtime) return realtime;
  const env = getEnv();
  realtime = createRealtime({
    secret: env.realtimeSecret,
    db: env.database,
    debugMode: process.env.NODE_ENV === "development",
  });
  return realtime;
}

/**
 * Seals one live query. The caller MUST have authorised `ids` first (admin session for admin kinds,
 * a verified player token for `me`). Sealed queries are bearer tokens valid ~60 s.
 */
export async function seal<K extends LiveKind>(kind: K, ids: LiveIds): Promise<SealedLiveQuery<LiveRowMap[K]>> {
  return getRealtime().seal({ query: toRawSql(liveDef(kind, ids)) });
}
