import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Column names are snake_case on purpose: Neon Realtime builds live rows from Postgres result
 * names, so server rows and live rows must share keys.
 *
 * Privacy boundary: `game.active_correct_slot`, `game.active_slot_images`,
 * `question.correct_answer` and `question_image.is_ai` must never be selected by a non-admin
 * live query or response before the reveal.
 */

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const adminUser = pgTable("admin_user", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  password_hash: text("password_hash").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Fixed-window counters for rate limiting (login attempts, joins). */
export const rateLimit = pgTable("rate_limit", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  window_start: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

export type SlotOption = { slot: string };
export type SlotImage = { slot: string; imageId: string };
export type RevealInfo = {
  correctSlot: string;
  voteCounts: Record<string, number>;
  explanation: string | null;
  /** How many players answered (several-picture questions: the base for each picture's flag share). */
  answers?: number;
};
export type Progress = {
  totals: Record<string, number>;
  completed: Record<string, number>;
};

export const game = pgTable(
  "game",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    rehearsal: boolean("rehearsal").notNull().default(false),
    phase: text("phase").notNull().default("LOBBY"),
    current_round: integer("current_round").notNull().default(1),
    active_question_id: uuid("active_question_id"),
    active_type: text("active_type"),
    active_prompt: text("active_prompt"),
    active_options: jsonb("active_options").$type<SlotOption[]>().notNull().default([]),
    /** PRIVATE: correct slot for the running question. */
    active_correct_slot: text("active_correct_slot"),
    /** PRIVATE: which image sits in which slot. */
    active_slot_images: jsonb("active_slot_images").$type<SlotImage[]>().notNull().default([]),
    question_started_at: timestamp("question_started_at", { withTimezone: true }),
    question_ends_at: timestamp("question_ends_at", { withTimezone: true }),
    question_duration_sec: integer("question_duration_sec").notNull().default(25),
    timer_expired: boolean("timer_expired").notNull().default(false),
    auto_run: boolean("auto_run").notNull().default(false),
    auto_next_at: timestamp("auto_next_at", { withTimezone: true }),
    auto_finish_phase: text("auto_finish_phase"),
    /** Written only at reveal; null while a question runs. */
    reveal: jsonb("reveal").$type<RevealInfo | null>(),
    progress: jsonb("progress").$type<Progress>().notNull().default({ totals: {}, completed: {} }),
    completed_question_ids: jsonb("completed_question_ids").$type<string[]>().notNull().default([]),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
    /**
     * Counters kept on the game row by the engine so the public live query reads this row only
     * (correlated count(*) subqueries made Neon Realtime re-run the query on every answer, and the
     * phase change behind them waited). See engine.ts "Counters".
     */
    player_count: integer("player_count").notNull().default(0),
    /** Answers to the active question. */
    answered_count: integer("answered_count").notNull().default(0),
    /**
     * Who the running question waits for: players allowed to answer (finalists in round 4) who were
     * online (seen < 30 s) when it started, plus anyone who joins, rejoins, heartbeats or answers
     * while it runs, minus kicked players. `eligible_count` = cardinality, shown as "x of y" and used by fast advance.
     */
    eligible_ids: uuid("eligible_ids").array().notNull().default(sql`'{}'::uuid[]`),
    eligible_count: integer("eligible_count").notNull().default(0),
    /** Bumped by a BEFORE UPDATE trigger on every write; clients drop rows older than what they hold. */
    version: integer("version").notNull().default(0),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("game_code_idx").on(t.code)],
);

export const question = pgTable(
  "question",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    game_id: uuid("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    type: text("type").notNull(), // "binary" | "pick_ai"
    position: integer("position").notNull().default(0),
    prompt: text("prompt").notNull(),
    explanation: text("explanation"),
    /** PRIVATE: "AI" | "HUMAN" for binary questions. */
    correct_answer: text("correct_answer"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("question_game_round_idx").on(t.game_id, t.round, t.position)],
);

export const questionImage = pgTable(
  "question_image",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question_id: uuid("question_id")
      .notNull()
      .references(() => question.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    /** PRIVATE. */
    is_ai: boolean("is_ai").notNull().default(false),
    mime: text("mime").notNull().default("image/webp"),
    bytes: bytea("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("question_image_question_idx").on(t.question_id)],
);

export const player = pgTable(
  "player",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    game_id: uuid("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    name_key: text("name_key").notNull(),
    avatar: text("avatar").notNull(),
    score: integer("score").notNull().default(0),
    finale_score: integer("finale_score").notNull().default(0),
    correct_count: integer("correct_count").notNull().default(0),
    total_answered: integer("total_answered").notNull().default(0),
    streak: integer("streak").notNull().default(0),
    total_response_ms: integer("total_response_ms").notNull().default(0),
    qualified: boolean("qualified").notNull().default(false),
    joined_at: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("player_game_name_idx").on(t.game_id, t.name_key),
    index("player_game_idx").on(t.game_id),
  ],
);

/** Kept apart from `player` so heartbeats don't push leaderboard updates. */
export const playerPresence = pgTable(
  "player_presence",
  {
    player_id: uuid("player_id")
      .primaryKey()
      .references(() => player.id, { onDelete: "cascade" }),
    game_id: uuid("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    last_seen_at: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("player_presence_game_idx").on(t.game_id)],
);

export const answer = pgTable(
  "answer",
  {
    question_id: uuid("question_id")
      .notNull()
      .references(() => question.id, { onDelete: "cascade" }),
    player_id: uuid("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    game_id: uuid("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    choice: text("choice").notNull(),
    answered_at: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
    response_ms: integer("response_ms").notNull(),
    /** Null until reveal. */
    is_correct: boolean("is_correct"),
    points: integer("points").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.question_id, t.player_id] }),
    index("answer_game_idx").on(t.game_id),
  ],
);

export type Game = typeof game.$inferSelect;
export type Question = typeof question.$inferSelect;
export type QuestionImage = typeof questionImage.$inferSelect;
export type Player = typeof player.$inferSelect;
export type Answer = typeof answer.$inferSelect;
