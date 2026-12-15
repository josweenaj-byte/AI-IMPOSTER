import "server-only";

import { randomInt } from "node:crypto";

import { and, asc, count, desc, eq, sql } from "drizzle-orm";

import { getDb, type Tx } from "../db/client";
import { answer, game, player, playerPresence, question, questionImage, type Game, type Player, type Progress } from "../db/schema";
import { HttpError } from "../http";
import { processImage, ImageRejectedError, type ProcessedImage } from "../images/process";
import { signPlayerToken, verifyPlayerToken } from "../auth/player";
import { generateGameCode } from "./codes";
import {
  ANSWER_GRACE_MS,
  cleanName,
  DEFAULT_SETTINGS,
  finishPhaseFor,
  isAnswerOpen,
  MAX_PLAYERS,
  nameKey,
  normalizeSettings,
  pointsFor,
  PRESENCE_WINDOW_MS,
  rankPlayers,
  shuffleSlots,
} from "./rules";
import { imageCountFor, questionTypeFor, type GameSettings, type Phase, type Round, type Slot } from "./types";

/**
 * The game engine. Every mutating function runs in ONE transaction that first locks the game row
 * (`SELECT … FOR UPDATE`), so concurrent calls for a game are serialised and each sees the state
 * the previous one committed. All time decisions use the database clock (`now()` of the
 * transaction), never the caller's.
 *
 * Exception: `heartbeat` is a single atomic upsert on `player_presence` and takes no game lock, so
 * 30 phones pinging every 10 s never queue behind a reveal.
 */

type GamePatch = Partial<typeof game.$inferInsert>;
type Locked = { g: Game; now: number };
type BankRow = { id: string; round: number; position: number };

const PRIVATE_RESET: GamePatch = {
  active_question_id: null,
  active_type: null,
  active_prompt: null,
  active_options: [],
  active_correct_slot: null,
  active_slot_images: [],
  question_started_at: null,
  question_ends_at: null,
  timer_expired: false,
  reveal: null,
};
const AUTO_OFF: GamePatch = { auto_run: false, auto_next_at: null, auto_finish_phase: null };

const dbNowMs = sql<number>`(extract(epoch from now()) * 1000)::float8`.mapWith(Number);

export function settingsOf(g: Pick<Game, "settings">): GameSettings {
  return normalizeSettings(g.settings);
}

function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(fn);
}

async function lockGame(t: Tx, gameId: string): Promise<Locked> {
  const rows = await t
    .select({ g: game, now: dbNowMs })
    .from(game)
    .where(eq(game.id, gameId))
    .for("update");
  if (!rows[0]) throw new HttpError(404, "GAME_NOT_FOUND", "That game doesn't exist.");
  return { g: rows[0].g, now: rows[0].now };
}

async function lockGameByCode(t: Tx, code: string): Promise<Locked> {
  const rows = await t
    .select({ g: game, now: dbNowMs })
    .from(game)
    .where(eq(game.code, code))
    .for("update");
  if (!rows[0]) throw new HttpError(404, "GAME_NOT_FOUND", "No game with that code.");
  return { g: rows[0].g, now: rows[0].now };
}

async function patchGame(t: Tx, id: string, patch: GamePatch): Promise<Game> {
  const [row] = await t
    .update(game)
    .set({ ...patch, updated_at: sql`now()` })
    .where(eq(game.id, id))
    .returning();
  return row;
}

async function loadBank(t: Tx, gameId: string): Promise<BankRow[]> {
  return t
    .select({ id: question.id, round: question.round, position: question.position })
    .from(question)
    .where(eq(question.game_id, gameId))
    .orderBy(asc(question.round), asc(question.position), asc(question.created_at), asc(question.id));
}

function progressOf(bank: BankRow[], completed: string[]): Progress {
  const done = new Set(completed);
  const totals: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0 };
  const comp: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0 };
  for (const q of bank) {
    const r = String(q.round);
    totals[r] = (totals[r] ?? 0) + 1;
    if (done.has(q.id)) comp[r] = (comp[r] ?? 0) + 1;
  }
  return { totals, completed: comp };
}

function nextUnplayed(bank: BankRow[], round: number, completed: string[]): BankRow | undefined {
  const done = new Set(completed);
  return bank.find((q) => q.round === round && !done.has(q.id));
}

function asRound(n: number): Round {
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  throw new HttpError(400, "INVALID_ROUND", "Round must be 1 to 4.");
}

const jsonParam = (v: unknown) => sql`${JSON.stringify(v)}::jsonb`;

/**
 * Undo the score effects of already-revealed answers (used when a played question or round is
 * re-run, which the old server double-counted), then delete every answer to those questions.
 * Streaks can't be rebuilt exactly and are left as they are.
 */
async function clearAnswers(t: Tx, g: Game, questionIds: string[], round: Round, revert: boolean): Promise<void> {
  if (questionIds.length === 0) return;
  const ids = sql`(SELECT jsonb_array_elements_text(${JSON.stringify(questionIds)}::jsonb)::uuid)`;
  if (revert) {
    const s = settingsOf(g);
    const scoreFactor = round === 4 && s.finaleResetScores ? 0 : 1;
    const finaleFactor = round === 4 ? 1 : 0;
    await t.execute(sql`
      UPDATE player p SET
        score = p.score - agg.points * ${scoreFactor}::int,
        finale_score = GREATEST(0, p.finale_score - agg.points * ${finaleFactor}::int),
        correct_count = GREATEST(0, p.correct_count - agg.correct),
        total_answered = GREATEST(0, p.total_answered - agg.answered),
        total_response_ms = GREATEST(0, p.total_response_ms - agg.response_ms)
      FROM (
        SELECT a.player_id, sum(a.points)::int AS points, count(*) FILTER (WHERE a.is_correct)::int AS correct,
               count(*)::int AS answered, sum(a.response_ms)::int AS response_ms
        FROM answer a WHERE a.question_id IN ${ids} AND a.is_correct IS NOT NULL
        GROUP BY a.player_id
      ) agg
      WHERE p.id = agg.player_id AND p.game_id = ${g.id}`);
  }
  await t.execute(sql`DELETE FROM answer WHERE question_id IN ${ids}`);
}

// ---------------------------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------------------------

export async function createGame({ name, rehearsal = false }: { name: string; rehearsal?: boolean }): Promise<Game> {
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new HttpError(400, "NAME_REQUIRED", "Give the game a name.");
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const [row] = await getDb()
        .insert(game)
        .values({
          code: generateGameCode(),
          name: clean,
          rehearsal,
          settings: DEFAULT_SETTINGS as unknown as Record<string, unknown>,
          progress: progressOf([], []),
        })
        .returning();
      return row;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new HttpError(500, "CODE_EXHAUSTED", "Couldn't find a free game code. Try again.");
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export async function listGames() {
  return getDb()
    .select({
      id: game.id,
      code: game.code,
      name: game.name,
      rehearsal: game.rehearsal,
      phase: game.phase,
      current_round: game.current_round,
      created_at: game.created_at,
      player_count: sql<number>`(SELECT count(*)::int FROM player p WHERE p.game_id = "game"."id")`.mapWith(Number),
      question_count: sql<number>`(SELECT count(*)::int FROM question q WHERE q.game_id = "game"."id")`.mapWith(Number),
    })
    .from(game)
    .orderBy(desc(game.created_at));
}

export async function getGameById(gameId: string): Promise<Game | null> {
  const [row] = await getDb().select().from(game).where(eq(game.id, gameId)).limit(1);
  return row ?? null;
}

export async function getGameByCode(code: string): Promise<Game | null> {
  const [row] = await getDb().select().from(game).where(eq(game.code, code)).limit(1);
  return row ?? null;
}

export async function updateGame(gameId: string, patch: { name?: string; rehearsal?: boolean }): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const next: GamePatch = {};
    if (patch.name !== undefined) {
      const clean = patch.name.trim().slice(0, 80);
      if (!clean) throw new HttpError(400, "NAME_REQUIRED", "Give the game a name.");
      next.name = clean;
    }
    if (patch.rehearsal !== undefined) next.rehearsal = patch.rehearsal;
    return Object.keys(next).length ? patchGame(t, g.id, next) : g;
  });
}

export async function deleteGame(gameId: string): Promise<void> {
  const rows = await getDb().delete(game).where(eq(game.id, gameId)).returning({ id: game.id });
  if (!rows[0]) throw new HttpError(404, "GAME_NOT_FOUND", "That game doesn't exist.");
}

export async function updateSettings(gameId: string, partial: unknown): Promise<GameSettings> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const settings = normalizeSettings(partial, settingsOf(g));
    await patchGame(t, g.id, { settings: settings as unknown as Record<string, unknown> });
    return settings;
  });
}

// ---------------------------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------------------------

export type JoinResult = { player: Player; token: string; gameId: string; rejoined: boolean };

/**
 * Join, or rejoin with a token. A name already in the game is never handed to a new device: while
 * its owner was seen in the last 30 s the answer is NAME_IN_USE, otherwise NAME_TAKEN (the owner
 * must come back with their token). Fixes the old "reclaim a disconnected name" hijack.
 */
export async function joinGame({
  code,
  name,
  avatar,
  token,
}: {
  code: string;
  name?: string;
  avatar?: string;
  token?: string | null;
}): Promise<JoinResult> {
  return tx(async (t) => {
    const { g, now } = await lockGameByCode(t, code);

    const claim = token ? await verifyPlayerToken(token, g.id) : null;
    if (claim) {
      const [existing] = await t
        .select()
        .from(player)
        .where(and(eq(player.id, claim.playerId), eq(player.game_id, g.id)));
      if (existing) {
        const patch: Partial<typeof player.$inferInsert> = {};
        if (avatar && avatar !== existing.avatar) patch.avatar = avatar;
        const wanted = name !== undefined ? cleanName(name) : "";
        if (wanted && wanted !== existing.name) {
          const key = nameKey(wanted);
          if (key !== existing.name_key) {
            const [clash] = await t
              .select({ id: player.id })
              .from(player)
              .where(and(eq(player.game_id, g.id), eq(player.name_key, key)));
            if (clash) throw new HttpError(409, "NAME_TAKEN", "Someone in this game already has that name.");
          }
          patch.name = wanted;
          patch.name_key = key;
        }
        const row = Object.keys(patch).length
          ? (await t.update(player).set(patch).where(eq(player.id, existing.id)).returning())[0]
          : existing;
        await touchPresence(t, row.id, g.id);
        return { player: row, token: await signPlayerToken({ gameId: g.id, playerId: row.id }), gameId: g.id, rejoined: true };
      }
    }

    const clean = cleanName(name ?? "");
    if (!clean) throw new HttpError(400, "NAME_REQUIRED", "Pick a name to play.");
    if (!avatar) throw new HttpError(400, "AVATAR_REQUIRED", "Pick an avatar.");
    if ((g.phase as Phase) === "FINALE_PODIUM") throw new HttpError(409, "GAME_FINISHED", "This game has finished.");
    const key = nameKey(clean);

    // One round trip for both checks: who holds this name (and when they were last seen), and how
    // many players there are. The game row lock above keeps both true until we commit.
    const check = await t.execute<{ n: number; holder_seen_ms: number | null; holder: boolean }>(sql`
      SELECT (SELECT count(*)::int FROM player WHERE game_id = ${g.id}) AS n,
             EXISTS (SELECT 1 FROM player WHERE game_id = ${g.id} AND name_key = ${key}) AS holder,
             (SELECT (extract(epoch from pp.last_seen_at) * 1000)::float8
                FROM player p2 JOIN player_presence pp ON pp.player_id = p2.id
               WHERE p2.game_id = ${g.id} AND p2.name_key = ${key}) AS holder_seen_ms`);
    const { n, holder, holder_seen_ms } = check.rows[0];
    if (holder) {
      const seen = holder_seen_ms === null ? 0 : Number(holder_seen_ms);
      if (now - seen < PRESENCE_WINDOW_MS) {
        throw new HttpError(409, "NAME_IN_USE", "That name is playing right now. Pick another one.");
      }
      throw new HttpError(409, "NAME_TAKEN", "That name is taken. If it's yours, rejoin from the phone you used.");
    }
    if (Number(n) >= MAX_PLAYERS) throw new HttpError(409, "GAME_FULL", `This game is full (${MAX_PLAYERS} players).`);

    // Player and presence in one statement.
    const inserted = await t.execute<Player>(sql`
      WITH ins AS (
        INSERT INTO player (game_id, name, name_key, avatar)
        VALUES (${g.id}, ${clean}, ${key}, ${avatar})
        RETURNING *
      ), pres AS (
        INSERT INTO player_presence (player_id, game_id, last_seen_at)
        SELECT id, ${g.id}, now() FROM ins
      )
      SELECT * FROM ins`);
    const row = inserted.rows[0];
    return { player: row, token: await signPlayerToken({ gameId: g.id, playerId: row.id }), gameId: g.id, rejoined: false };
  });
}

async function touchPresence(t: Tx, playerId: string, gameId: string): Promise<void> {
  await t
    .insert(playerPresence)
    .values({ player_id: playerId, game_id: gameId })
    .onConflictDoUpdate({ target: playerPresence.player_id, set: { last_seen_at: sql`now()` } });
}

/** Marks the player as seen. Throws 401 PLAYER_UNKNOWN if they were kicked or never existed. */
export async function heartbeat(gameId: string, playerId: string): Promise<void> {
  const result = await getDb().execute(sql`
    INSERT INTO player_presence (player_id, game_id, last_seen_at)
    SELECT p.id, p.game_id, now() FROM player p WHERE p.id = ${playerId} AND p.game_id = ${gameId}
    ON CONFLICT (player_id) DO UPDATE SET last_seen_at = now()
    RETURNING player_id`);
  if (result.rows.length === 0) throw new HttpError(401, "PLAYER_UNKNOWN", "You're no longer in this game. Join again.");
}

export async function kickPlayer(gameId: string, playerId: string): Promise<void> {
  await tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const rows = await t
      .delete(player)
      .where(and(eq(player.id, playerId), eq(player.game_id, g.id)))
      .returning({ id: player.id });
    if (!rows[0]) throw new HttpError(404, "PLAYER_NOT_FOUND", "That player isn't in this game.");
    await patchGame(t, g.id, {});
  });
}

export async function toggleFinalist(gameId: string, playerId: string): Promise<{ qualified: boolean }> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const [row] = await t
      .update(player)
      .set({ qualified: sql`NOT ${player.qualified}` })
      .where(and(eq(player.id, playerId), eq(player.game_id, g.id)))
      .returning({ qualified: player.qualified });
    if (!row) throw new HttpError(404, "PLAYER_NOT_FOUND", "That player isn't in this game.");
    await patchGame(t, g.id, {});
    return row;
  });
}

// ---------------------------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------------------------

export type SubmitResult = { choice: string; responseMs: number; duplicate: boolean; revealed: boolean };

type AnswerRow = {
  phase: Phase;
  timer_expired: boolean;
  question_ends_at: Date | null;
  active_question_id: string | null;
  current_round: number;
  active_options: { slot: string }[];
  auto_run: boolean;
  settings: unknown;
  now_ms: number;
  player_id: string | null;
  qualified: boolean | null;
  inserted: { choice: string; response_ms: number } | null;
  existing: { choice: string; response_ms: number } | null;
};

/**
 * One statement, one round trip, no exclusive lock: 30 phones answering at once run in parallel.
 * `FOR SHARE` on the game row still orders every answer against a reveal (which takes
 * `FOR UPDATE`), so an answer either lands before the reveal scores it or sees the question closed.
 * The open/finalist/option checks live in the INSERT's WHERE; when nothing is inserted, the same
 * row tells us why. First answer locks (`ON CONFLICT DO NOTHING`).
 */
export async function submitAnswer(gameId: string, playerId: string, choice: string): Promise<SubmitResult> {
  const res = await getDb().execute<AnswerRow>(sql`
    WITH g AS (
      SELECT id, phase, timer_expired, question_ends_at, question_started_at, active_question_id,
             current_round, active_options, auto_run, settings,
             (extract(epoch from now()) * 1000)::float8 AS now_ms
      FROM game WHERE id = ${gameId} FOR SHARE
    ),
    p AS (SELECT id, qualified FROM player WHERE id = ${playerId} AND game_id = ${gameId}),
    ins AS (
      INSERT INTO answer (question_id, player_id, game_id, choice, response_ms)
      SELECT g.active_question_id, p.id, g.id, ${choice},
             greatest(0, round(g.now_ms - extract(epoch from coalesce(g.question_started_at, now())) * 1000))::int
      FROM g, p
      WHERE g.phase = 'QUESTION' AND NOT g.timer_expired
        AND g.active_question_id IS NOT NULL AND g.question_ends_at IS NOT NULL
        AND g.now_ms <= extract(epoch from g.question_ends_at) * 1000 + ${ANSWER_GRACE_MS}
        AND (g.current_round <> 4 OR p.qualified)
        AND g.active_options @> jsonb_build_array(jsonb_build_object('slot', ${choice}::text))
      ON CONFLICT (question_id, player_id) DO NOTHING
      RETURNING choice, response_ms
    ),
    pres AS (
      INSERT INTO player_presence (player_id, game_id, last_seen_at)
      SELECT p.id, ${gameId}, now() FROM p
      ON CONFLICT (player_id) DO UPDATE SET last_seen_at = now()
    )
    SELECT g.phase, g.timer_expired, g.question_ends_at, g.active_question_id, g.current_round,
           g.active_options, g.auto_run, g.settings, g.now_ms,
           p.id AS player_id, p.qualified,
           (SELECT json_build_object('choice', i.choice, 'response_ms', i.response_ms) FROM ins i) AS inserted,
           (SELECT json_build_object('choice', a.choice, 'response_ms', a.response_ms)
              FROM answer a WHERE a.question_id = g.active_question_id AND a.player_id = p.id) AS existing
    FROM g LEFT JOIN p ON true`);

  const row = res.rows[0];
  if (!row) throw new HttpError(404, "GAME_NOT_FOUND", "That game doesn't exist.");
  if (!row.player_id) throw new HttpError(401, "PLAYER_UNKNOWN", "You're no longer in this game. Join again.");

  if (row.inserted) {
    const revealed =
      row.auto_run && settingsOf({ settings: row.settings as Game["settings"] }).fastAdvanceWhenAllAnswered && row.active_question_id
        ? await maybeFastAdvance(gameId, row.active_question_id)
        : false;
    return { choice: row.inserted.choice, responseMs: Number(row.inserted.response_ms), duplicate: false, revealed };
  }
  const now = Number(row.now_ms);
  if (!row.active_question_id || !isAnswerOpen({ phase: row.phase, timerExpired: row.timer_expired, endsAt: row.question_ends_at, now })) {
    throw new HttpError(409, "ANSWER_CLOSED", "Time's up. Answers are locked.");
  }
  if (row.current_round === 4 && !row.qualified) {
    throw new HttpError(403, "NOT_FINALIST", "Only finalists answer in the finale. Enjoy the show!");
  }
  if (!row.active_options.some((o) => o.slot === choice)) {
    throw new HttpError(400, "INVALID_CHOICE", "That isn't one of the options.");
  }
  // Open and valid, so nothing was inserted because the first answer already locked. `existing`
  // comes from the statement's snapshot (only ever an earlier answer); if a concurrent duplicate
  // committed after that snapshot, read it now.
  if (row.existing) {
    return { choice: row.existing.choice, responseMs: Number(row.existing.response_ms), duplicate: true, revealed: false };
  }
  const [first] = await getDb()
    .select({ choice: answer.choice, response_ms: answer.response_ms })
    .from(answer)
    .where(and(eq(answer.question_id, row.active_question_id), eq(answer.player_id, playerId)));
  if (first) return { choice: first.choice, responseMs: first.response_ms, duplicate: true, revealed: false };
  throw new HttpError(409, "ANSWER_CLOSED", "Time's up. Answers are locked.");
}

const ALL_ANSWERED_SQL = (gameId: string, questionId: string) => sql`
  SELECT count(*)::int AS eligible, count(a.player_id)::int AS answered
  FROM game g
  JOIN player p ON p.game_id = g.id
  JOIN player_presence pp ON pp.player_id = p.id
  LEFT JOIN answer a ON a.player_id = p.id AND a.question_id = ${questionId}
  WHERE g.id = ${gameId}
    AND (g.current_round <> 4 OR p.qualified)
    AND pp.last_seen_at > now() - make_interval(secs => ${PRESENCE_WINDOW_MS / 1000}::int)`;

async function allAnswered(db: Pick<Tx, "execute">, gameId: string, questionId: string): Promise<boolean> {
  const res = await db.execute<{ eligible: number; answered: number }>(ALL_ANSWERED_SQL(gameId, questionId));
  const { eligible, answered } = res.rows[0] ?? { eligible: 0, answered: 0 };
  return Number(eligible) > 0 && Number(answered) >= Number(eligible);
}

/**
 * Auto-run "everyone answered → reveal now". Checked without a lock first (cheap, runs after every
 * answer); only when it looks complete do we take the game lock, re-check under it and reveal once.
 */
async function maybeFastAdvance(gameId: string, questionId: string): Promise<boolean> {
  if (!(await allAnswered(getDb(), gameId, questionId))) return false;
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    if (g.phase !== "QUESTION" || g.active_question_id !== questionId || !g.auto_run) return false;
    if (!settingsOf(g).fastAdvanceWhenAllAnswered) return false;
    if (!(await allAnswered(t, gameId, questionId))) return false;
    await doReveal(t, g, now, { schedule: true });
    return true;
  });
}

// ---------------------------------------------------------------------------------------------
// Flow
// ---------------------------------------------------------------------------------------------

async function startQuestionTx(t: Tx, g: Game, now: number, questionId: string, { keepAutoRun }: { keepAutoRun: boolean }): Promise<Game> {
  const [q] = await t
    .select()
    .from(question)
    .where(and(eq(question.id, questionId), eq(question.game_id, g.id)));
  if (!q) throw new HttpError(404, "QUESTION_NOT_FOUND", "That question isn't in this game.");
  const round = asRound(q.round);
  const settings = settingsOf(g);

  if (round === 4) {
    const [{ n }] = await t
      .select({ n: count() })
      .from(player)
      .where(and(eq(player.game_id, g.id), eq(player.qualified, true)));
    if (Number(n) === 0) throw new HttpError(409, "NO_FINALISTS", "Qualify the finalists before the finale.");
  }

  const images = await t
    .select({ id: questionImage.id, is_ai: questionImage.is_ai })
    .from(questionImage)
    .where(eq(questionImage.question_id, q.id))
    .orderBy(asc(questionImage.position), asc(questionImage.id));
  if (images.length !== imageCountFor(round)) {
    throw new HttpError(409, "QUESTION_INCOMPLETE", "This question doesn't have the right number of images.");
  }

  let completed = g.completed_question_ids;
  const replay = completed.includes(q.id);
  // A replayed question loses its previous answers and their points; a never-revealed one only
  // loses stray answers (e.g. the host went back to the lobby mid-question).
  await clearAnswers(t, g, [q.id], round, replay);
  if (replay) completed = completed.filter((id) => id !== q.id);

  let options: { slot: Slot }[];
  let correct: Slot;
  let slotImages: { slot: string; imageId: string }[];
  if (q.type === "binary") {
    if (q.correct_answer !== "AI" && q.correct_answer !== "HUMAN") {
      throw new HttpError(409, "QUESTION_INCOMPLETE", "This question has no correct answer set.");
    }
    options = [{ slot: "HUMAN" }, { slot: "AI" }];
    correct = q.correct_answer;
    slotImages = [{ slot: "A", imageId: images[0].id }];
  } else {
    const shuffled = shuffleSlots(images, (max) => randomInt(max));
    options = shuffled.slots.map((s) => ({ slot: s.slot }));
    correct = shuffled.correctSlot;
    slotImages = shuffled.slots.map((s) => ({ slot: s.slot, imageId: s.imageId }));
  }

  const duration = settings.roundTimers[String(round) as "1"];
  const patch: GamePatch = {
    phase: "QUESTION",
    current_round: round,
    active_question_id: q.id,
    active_type: q.type,
    active_prompt: q.prompt,
    active_options: options,
    active_correct_slot: correct,
    active_slot_images: slotImages,
    question_started_at: new Date(now),
    question_ends_at: new Date(now + duration * 1000),
    question_duration_sec: duration,
    timer_expired: false,
    reveal: null,
    auto_run: keepAutoRun ? g.auto_run : false,
    auto_next_at: null,
    auto_finish_phase: null,
    completed_question_ids: completed,
    progress: progressOf(await loadBank(t, g.id), completed),
  };
  return patchGame(t, g.id, patch);
}

async function doReveal(t: Tx, g: Game, now: number, { schedule }: { schedule: boolean }): Promise<Game> {
  const qid = g.active_question_id;
  if (!qid || (g.phase as Phase) !== "QUESTION") throw new HttpError(409, "NOTHING_TO_REVEAL", "No question is running.");
  const [q] = await t.select({ explanation: question.explanation }).from(question).where(eq(question.id, qid));
  const round = asRound(g.current_round);
  const settings = settingsOf(g);
  const correct = g.active_correct_slot as Slot;

  const rows = await t
    .select({ player_id: answer.player_id, choice: answer.choice, response_ms: answer.response_ms })
    .from(answer)
    .where(eq(answer.question_id, qid));
  const voteCounts: Record<string, number> = Object.fromEntries(g.active_options.map((o) => [o.slot, 0]));
  const scored = rows.map((a) => {
    voteCounts[a.choice] = (voteCounts[a.choice] ?? 0) + 1;
    const ok = a.choice === correct;
    return {
      player_id: a.player_id,
      correct: ok,
      points: pointsFor({ round, correct: ok, responseMs: a.response_ms, durationMs: g.question_duration_sec * 1000, settings }),
    };
  });

  if (scored.length) {
    await t.execute(sql`
      UPDATE answer a SET is_correct = v.correct, points = v.points
      FROM jsonb_to_recordset(${jsonParam(scored)}) AS v(player_id uuid, correct boolean, points int)
      WHERE a.question_id = ${qid} AND a.player_id = v.player_id`);
    const scoreFactor = round === 4 && settings.finaleResetScores ? 0 : 1;
    const finaleFactor = round === 4 ? 1 : 0;
    await t.execute(sql`
      UPDATE player p SET
        total_answered = p.total_answered + 1,
        total_response_ms = p.total_response_ms + a.response_ms,
        correct_count = p.correct_count + CASE WHEN a.is_correct THEN 1 ELSE 0 END,
        score = p.score + a.points * ${scoreFactor}::int,
        finale_score = p.finale_score + a.points * ${finaleFactor}::int,
        streak = CASE WHEN a.is_correct THEN p.streak + 1 ELSE 0 END
      FROM answer a
      WHERE a.question_id = ${qid} AND a.player_id = p.id AND p.game_id = ${g.id}
        AND (${round}::int <> 4 OR p.qualified)`);
  }
  // A missed question breaks the streak.
  await t.execute(sql`
    UPDATE player p SET streak = 0
    WHERE p.game_id = ${g.id} AND p.streak <> 0 AND (${round}::int <> 4 OR p.qualified)
      AND NOT EXISTS (SELECT 1 FROM answer a WHERE a.question_id = ${qid} AND a.player_id = p.id)`);

  const completed = g.completed_question_ids.includes(qid) ? g.completed_question_ids : [...g.completed_question_ids, qid];
  const bank = await loadBank(t, g.id);
  const auto = g.auto_run && schedule;
  const finish = auto && !nextUnplayed(bank, round, completed) ? finishPhaseFor(round) : null;

  const next = await patchGame(t, g.id, {
    phase: "REVEAL",
    timer_expired: true,
    reveal: { correctSlot: correct, voteCounts, explanation: q?.explanation ?? null },
    completed_question_ids: completed,
    progress: progressOf(bank, completed),
    auto_next_at: auto ? new Date(now + settings.autoAdvanceDelaySec * 1000) : null,
    auto_finish_phase: finish,
  });
  if (auto && settings.autoAdvanceDelaySec === 0) return advance(t, next, now, bank);
  return next;
}

/** From a reveal: the round's finish phase if one is due, else the next unplayed question, else finish. */
async function advance(t: Tx, g: Game, now: number, bank?: BankRow[]): Promise<Game> {
  if (g.auto_finish_phase === "FINALE_PODIUM" || g.auto_finish_phase === "LEADERBOARD") {
    return finishTo(t, g, g.auto_finish_phase);
  }
  const next = nextUnplayed(bank ?? (await loadBank(t, g.id)), g.current_round, g.completed_question_ids);
  if (!next) return finishTo(t, g, finishPhaseFor(g.current_round));
  return startQuestionTx(t, g, now, next.id, { keepAutoRun: true });
}

function finishTo(t: Tx, g: Game, phase: "LEADERBOARD" | "FINALE_PODIUM"): Promise<Game> {
  return patchGame(t, g.id, phase === "FINALE_PODIUM" ? { phase, current_round: 4, ...AUTO_OFF } : { phase, ...AUTO_OFF });
}

export type TickResult = { advanced: boolean; phase: Phase };

/**
 * Called by any client when it thinks a deadline passed. Advances only if the DATABASE clock agrees:
 *   - QUESTION: `question_ends_at + 750 ms grace <= now()` → timer expires; reveal when
 *     autoRevealOnTimeout or auto-run.
 *   - REVEAL in auto-run: `auto_next_at <= now()` → next question or the round's finish phase.
 * The game-row lock makes it idempotent: of N concurrent ticks, one advances, the rest see the new
 * state and do nothing.
 */
export async function tick(gameId: string): Promise<TickResult> {
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    const phase = g.phase as Phase;
    if (phase === "QUESTION" && !g.timer_expired && g.question_ends_at) {
      if (new Date(g.question_ends_at).getTime() + ANSWER_GRACE_MS > now) return { advanced: false, phase };
      const s = settingsOf(g);
      if (s.autoRevealOnTimeout || g.auto_run) {
        const next = await doReveal(t, g, now, { schedule: true });
        return { advanced: true, phase: next.phase as Phase };
      }
      await patchGame(t, g.id, { timer_expired: true });
      return { advanced: true, phase };
    }
    if (phase === "REVEAL" && g.auto_run && g.auto_next_at && new Date(g.auto_next_at).getTime() <= now) {
      const next = await advance(t, g, now);
      return { advanced: true, phase: next.phase as Phase };
    }
    return { advanced: false, phase };
  });
}

/** Starts a round in auto-run: plays its unplayed questions in order (replays it if all were played). */
export async function startRound(gameId: string, roundInput: number): Promise<Game> {
  const round = asRound(roundInput);
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    const bank = await loadBank(t, g.id);
    const inRound = bank.filter((q) => q.round === round);
    if (inRound.length === 0) throw new HttpError(409, "NO_QUESTIONS", `Round ${round} has no questions yet.`);
    let completed = g.completed_question_ids;
    if (!nextUnplayed(bank, round, completed)) {
      const ids = inRound.map((q) => q.id);
      await clearAnswers(t, g, ids, round, true);
      completed = completed.filter((id) => !ids.includes(id));
    }
    const first = nextUnplayed(bank, round, completed)!;
    return startQuestionTx(t, { ...g, auto_run: true, completed_question_ids: completed }, now, first.id, { keepAutoRun: true });
  });
}

/** Manual mode: run one specific question (turns auto-run off). */
export async function startQuestion(gameId: string, questionId: string): Promise<Game> {
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    return startQuestionTx(t, g, now, questionId, { keepAutoRun: false });
  });
}

/** Manual mode: the next unplayed question of the current round. */
export async function startNextQuestion(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    const next = nextUnplayed(await loadBank(t, g.id), g.current_round, g.completed_question_ids);
    if (!next) throw new HttpError(409, "ROUND_COMPLETE", `Every question in round ${g.current_round} has been played.`);
    return startQuestionTx(t, g, now, next.id, { keepAutoRun: true });
  });
}

export async function stopAutoRun(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    return patchGame(t, g.id, AUTO_OFF);
  });
}

/** Admin reveal of the running question (also before the timer ends). */
export async function reveal(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    return doReveal(t, g, now, { schedule: true });
  });
}

/** Stop the timer, reveal (scores once) and go straight on to the next question or the finish phase. */
export async function skipQuestion(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g, now } = await lockGame(t, gameId);
    const phase = g.phase as Phase;
    if (phase === "QUESTION") {
      const revealed = await doReveal(t, g, now, { schedule: false });
      return advance(t, revealed, now);
    }
    if (phase === "REVEAL") return advance(t, g, now);
    throw new HttpError(409, "NOTHING_TO_SKIP", "No question is running.");
  });
}

export async function showLeaderboard(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    return patchGame(t, g.id, { phase: "LEADERBOARD", ...AUTO_OFF });
  });
}

/**
 * Marks the top `count` (4|5, default settings.finalistCount) by pre-finale score as finalists and
 * clears finale scores. `current_round` is capped at 3 (not forced to 3 as the old server did): the
 * qualification screen ranks pre-finale scores, so round 4 only becomes current when the finale
 * starts — otherwise `finaleResetScores` would show everyone at 0 during qualification.
 */
export async function qualify(gameId: string, countInput?: number): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const settings = settingsOf(g);
    const n = countInput === undefined ? settings.finalistCount : countInput;
    if (n !== 4 && n !== 5) throw new HttpError(400, "INVALID_COUNT", "Finalist count must be 4 or 5.");
    const players = await t.select().from(player).where(eq(player.game_id, g.id));
    const ranked = rankPlayers(players, { useFinaleScore: false });
    const ids = ranked.slice(0, n).map((p) => p.id);
    await t.execute(sql`
      UPDATE player SET finale_score = 0,
        qualified = id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)
      WHERE game_id = ${g.id}`);
    return patchGame(t, g.id, {
      phase: "QUALIFICATION",
      current_round: Math.min(g.current_round, 3),
      settings: { ...settings, finalistCount: n } as unknown as Record<string, unknown>,
      ...AUTO_OFF,
    });
  });
}

export async function showPodium(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    return patchGame(t, g.id, { phase: "FINALE_PODIUM", current_round: 4, ...AUTO_OFF });
  });
}

export async function returnToLobby(gameId: string): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    return patchGame(t, g.id, { phase: "LOBBY", ...PRIVATE_RESET, ...AUTO_OFF });
  });
}

export async function resetGame(gameId: string, { keepPlayers = false }: { keepPlayers?: boolean } = {}): Promise<Game> {
  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    await t.delete(answer).where(eq(answer.game_id, g.id));
    if (keepPlayers) {
      await t
        .update(player)
        .set({ score: 0, finale_score: 0, correct_count: 0, total_answered: 0, streak: 0, total_response_ms: 0, qualified: false })
        .where(eq(player.game_id, g.id));
    } else {
      await t.delete(player).where(eq(player.game_id, g.id));
    }
    return patchGame(t, g.id, {
      phase: "LOBBY",
      current_round: 1,
      ...PRIVATE_RESET,
      ...AUTO_OFF,
      completed_question_ids: [],
      progress: progressOf(await loadBank(t, g.id), []),
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------------------------

export type QuestionInput = {
  round: number;
  prompt?: string;
  explanation?: string | null;
  /** Binary rounds (1, 4): is the single image AI or HUMAN? */
  correctAnswer?: "AI" | "HUMAN";
  /** Pick rounds (2, 3): index into `files` of the one AI image. */
  aiIndex?: number;
};

const DEFAULT_PROMPTS = {
  binary: "AI-generated or made by a human?",
  pick_ai: "One of these is the AI imposter. Which one?",
} as const;

export async function createQuestion(gameId: string, input: QuestionInput, files: (Buffer | Uint8Array)[]): Promise<{ id: string }> {
  const round = asRound(input.round);
  const type = questionTypeFor(round);
  const expected = imageCountFor(round);
  if (files.length !== expected) {
    throw new HttpError(400, "WRONG_IMAGE_COUNT", `Round ${round} needs exactly ${expected} image${expected === 1 ? "" : "s"}.`);
  }
  let aiFlags: boolean[];
  if (type === "binary") {
    if (input.correctAnswer !== "AI" && input.correctAnswer !== "HUMAN") {
      throw new HttpError(400, "CORRECT_ANSWER_REQUIRED", "Say whether the image is AI or human.");
    }
    aiFlags = [input.correctAnswer === "AI"];
  } else {
    const ai = input.aiIndex;
    if (typeof ai !== "number" || !Number.isInteger(ai) || ai < 0 || ai >= expected) {
      throw new HttpError(400, "AI_IMAGE_REQUIRED", "Mark exactly one image as the AI imposter.");
    }
    aiFlags = files.map((_, i) => i === ai);
  }

  // Heavy work before taking the game lock.
  let processed: ProcessedImage[];
  try {
    processed = await Promise.all(files.map((f) => processImage(f)));
  } catch (err) {
    if (err instanceof ImageRejectedError) throw new HttpError(err.status, err.code, err.message);
    throw err;
  }

  const prompt = (input.prompt ?? "").trim().slice(0, 300) || DEFAULT_PROMPTS[type];
  const explanation = (input.explanation ?? "").trim().slice(0, 1000) || null;

  return tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const [{ max }] = await t
      .select({ max: sql<number | null>`max(${question.position})`.mapWith(Number) })
      .from(question)
      .where(and(eq(question.game_id, g.id), eq(question.round, round)));
    const position = max === null || Number.isNaN(max) ? 0 : max + 1;
    const [q] = await t
      .insert(question)
      .values({
        game_id: g.id,
        round,
        type,
        position,
        prompt,
        explanation,
        correct_answer: type === "binary" ? input.correctAnswer! : null,
      })
      .returning({ id: question.id });
    await t.insert(questionImage).values(
      processed.map((img, i) => ({
        question_id: q.id,
        position: i,
        is_ai: aiFlags[i],
        mime: img.mime,
        bytes: img.bytes,
        width: img.width,
        height: img.height,
      })),
    );
    await patchGame(t, g.id, { progress: progressOf(await loadBank(t, g.id), g.completed_question_ids) });
    return { id: q.id };
  });
}

export async function deleteQuestion(gameId: string, questionId: string): Promise<void> {
  await tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const phase = g.phase as Phase;
    const isActive = g.active_question_id === questionId;
    if (isActive && (phase === "QUESTION" || phase === "REVEAL")) {
      throw new HttpError(409, "QUESTION_ACTIVE", "That question is on screen. Move on before deleting it.");
    }
    const rows = await t
      .delete(question)
      .where(and(eq(question.id, questionId), eq(question.game_id, g.id)))
      .returning({ id: question.id });
    if (!rows[0]) throw new HttpError(404, "QUESTION_NOT_FOUND", "That question isn't in this game.");
    const completed = g.completed_question_ids.filter((id) => id !== questionId);
    await patchGame(t, g.id, {
      ...(isActive ? PRIVATE_RESET : {}),
      completed_question_ids: completed,
      progress: progressOf(await loadBank(t, g.id), completed),
    });
  });
}

/** Sets the play order of one round. `order` must list every question of that round exactly once. */
export async function reorderQuestions(gameId: string, { round: roundInput, order }: { round: number; order: string[] }): Promise<void> {
  const round = asRound(roundInput);
  await tx(async (t) => {
    const { g } = await lockGame(t, gameId);
    const bank = (await loadBank(t, g.id)).filter((q) => q.round === round);
    const ids = new Set(bank.map((q) => q.id));
    if (order.length !== ids.size || new Set(order).size !== order.length || !order.every((id) => ids.has(id))) {
      throw new HttpError(400, "INVALID_ORDER", `List every round ${round} question exactly once.`);
    }
    await t.execute(sql`
      UPDATE question q SET position = v.position
      FROM jsonb_to_recordset(${jsonParam(order.map((id, position) => ({ id, position })))}) AS v(id uuid, position int)
      WHERE q.id = v.id AND q.game_id = ${g.id}`);
    await patchGame(t, g.id, {});
  });
}

/** Copies every question (and its images) of another game to the end of this game's rounds. */
export async function copyQuestions(toGameId: string, fromGameId: string): Promise<{ copied: number }> {
  if (toGameId === fromGameId) throw new HttpError(400, "SAME_GAME", "Pick a different game to copy from.");
  return tx(async (t) => {
    const { g } = await lockGame(t, toGameId);
    const [src] = await t.select({ id: game.id }).from(game).where(eq(game.id, fromGameId));
    if (!src) throw new HttpError(404, "GAME_NOT_FOUND", "The game to copy from doesn't exist.");
    const source = await t
      .select()
      .from(question)
      .where(eq(question.game_id, fromGameId))
      .orderBy(asc(question.round), asc(question.position), asc(question.created_at));
    if (source.length === 0) return { copied: 0 };
    const bank = await loadBank(t, g.id);
    const nextPos: Record<number, number> = {};
    for (const q of bank) nextPos[q.round] = Math.max(nextPos[q.round] ?? 0, q.position + 1);
    const mapping = source.map((q) => ({ old_id: q.id, new_id: crypto.randomUUID() }));
    await t.insert(question).values(
      source.map((q, i) => ({
        id: mapping[i].new_id,
        game_id: g.id,
        round: q.round,
        type: q.type,
        position: (nextPos[q.round] = (nextPos[q.round] ?? 0) + 1) - 1,
        prompt: q.prompt,
        explanation: q.explanation,
        correct_answer: q.correct_answer,
      })),
    );
    await t.execute(sql`
      INSERT INTO question_image (question_id, position, is_ai, mime, bytes, width, height)
      SELECT m.new_id, i.position, i.is_ai, i.mime, i.bytes, i.width, i.height
      FROM question_image i
      JOIN jsonb_to_recordset(${jsonParam(mapping)}) AS m(old_id uuid, new_id uuid) ON m.old_id = i.question_id`);
    await patchGame(t, g.id, { progress: progressOf(await loadBank(t, g.id), g.completed_question_ids) });
    return { copied: source.length };
  });
}

// ---------------------------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------------------------

/**
 * Bytes for one slot of the RUNNING question, or null. Only while the phase is QUESTION or REVEAL
 * and only for the active question, so old or future images can't be fetched by guessing.
 */
export async function activeSlotImage(code: string, questionId: string, slot: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const rows = await getDb().execute<{ bytes: Buffer; mime: string }>(sql`
    SELECT i.bytes, i.mime
    FROM game g
    CROSS JOIN LATERAL jsonb_to_recordset(g.active_slot_images) AS s(slot text, "imageId" uuid)
    JOIN question_image i ON i.id = s."imageId" AND i.question_id = g.active_question_id
    WHERE g.code = ${code} AND g.phase IN ('QUESTION', 'REVEAL')
      AND g.active_question_id = ${questionId} AND s.slot = ${slot}
    LIMIT 1`);
  const row = rows.rows[0];
  return row ? { bytes: Buffer.from(row.bytes), mime: row.mime } : null;
}

export async function adminImage(imageId: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const [row] = await getDb()
    .select({ bytes: questionImage.bytes, mime: questionImage.mime })
    .from(questionImage)
    .where(eq(questionImage.id, imageId))
    .limit(1);
  return row ? { bytes: Buffer.from(row.bytes), mime: row.mime } : null;
}
