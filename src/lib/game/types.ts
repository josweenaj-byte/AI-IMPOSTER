/** Shared between server and client. No server-only imports here. */

export const PHASES = ["LOBBY", "QUESTION", "REVEAL", "LEADERBOARD", "QUALIFICATION", "FINALE_PODIUM"] as const;
export type Phase = (typeof PHASES)[number];

export type Round = 1 | 2 | 3 | 4;
export const ROUNDS: Round[] = [1, 2, 3, 4];

export type QuestionType = "binary" | "pick_ai";
export type PickSlot = "A" | "B" | "C" | "D";
export type BinarySlot = "AI" | "HUMAN";
export type Slot = PickSlot | BinarySlot;

/** Round 1 and 4 show one image (AI or human?); rounds 2 and 3 pick the AI out of 2 or 4. */
export function questionTypeFor(round: Round): QuestionType {
  return round === 2 || round === 3 ? "pick_ai" : "binary";
}
export function imageCountFor(round: Round): number {
  return round === 2 ? 2 : round === 3 ? 4 : 1;
}

export type PerRound<T> = Record<"1" | "2" | "3" | "4", T>;

/** The top 5 teams by score go through to the finale (round 4). Fixed for every game. */
export const FINALIST_COUNT = 5;

export type GameSettings = {
  /** Always FINALIST_COUNT; kept in settings so the stage and phones can read it. */
  finalistCount: typeof FINALIST_COUNT;
  roundTimers: PerRound<number>;
  roundPoints: PerRound<number>;
  speedBonusMax: PerRound<number>;
  /** false: finale points add to the overall score; true: the podium ranks finale points only. */
  finaleResetScores: boolean;
  /** Also show the question images on player phones (not only the big screen). */
  mirrorImagesToPlayers: boolean;
  autoRevealOnTimeout: boolean;
  /** Seconds the reveal stays up before the next question in an auto-run round. */
  autoAdvanceDelaySec: number;
  fastAdvanceWhenAllAnswered: boolean;
};

/** Row of the public state live query (`publicStateQuery`). Never carries the answer before reveal. */
export type PublicStateRow = {
  id: string;
  code: string;
  name: string;
  rehearsal: boolean;
  phase: Phase;
  current_round: number;
  active_question_id: string | null;
  active_type: QuestionType | null;
  active_prompt: string | null;
  active_options: { slot: Slot }[];
  question_started_at: Date | null;
  question_ends_at: Date | null;
  question_duration_sec: number;
  timer_expired: boolean;
  auto_run: boolean;
  auto_next_at: Date | null;
  /**
   * `correctSlot`: "AI" | "HUMAN" for a single image; for several, every AI slot in slot order
   * ("AC"), or "" when none of them is AI. `voteCounts`: per slot, how many chose / flagged it.
   */
  reveal: { correctSlot: string; voteCounts: Record<string, number>; explanation: string | null; answers?: number } | null;
  progress: { totals: Record<string, number>; completed: Record<string, number> };
  public_settings: Pick<GameSettings, "finalistCount" | "finaleResetScores" | "mirrorImagesToPlayers">;
  /** Answers to the active question. */
  answered_count: number;
  /**
   * Who the running question waits for: players allowed to answer (finalists in round 4) who were
   * online (seen < 30 s) when it started, plus anyone who joins, rejoins, comes back online
   * (heartbeat) or answers while it runs.
   * Fast advance fires when answered_count reaches it, so "x of y" and the auto-reveal agree.
   */
  eligible_count: number;
  player_count: number;
  /** Increases on every write to the game row. Keep the newest row; drop older ones (stale polls). */
  version: number;
};

/** Row of the leaderboard live query. */
export type LeaderboardRow = {
  id: string;
  name: string;
  avatar: string;
  score: number;
  finale_score: number;
  correct_count: number;
  total_answered: number;
  streak: number;
  total_response_ms: number;
  qualified: boolean;
  joined_at: Date;
};

export type RankedRow = LeaderboardRow & { rank: number; display_score: number };

/** Row of a player's own live query. */
export type MeRow = LeaderboardRow & {
  /** "AI" | "HUMAN", or for several pictures the sorted slots marked AI ("AC", "" for none). */
  answer_choice: string | null;
  answer_is_correct: boolean | null;
  answer_points: number | null;
  answer_question_id: string | null;
};

/** Admin-only live vote split for the running question. */
export type VoteRow = { choice: string; votes: number };

export type ApiError = { error: { code: string; message: string } };

/** Admin-only: the whole game row (includes the correct slot of the running question). */
export type AdminGameRow = PublicStateRow & {
  active_correct_slot: string | null;
  auto_finish_phase: "LEADERBOARD" | "FINALE_PODIUM" | null;
  completed_question_ids: string[];
  settings: GameSettings;
  created_at: Date;
};

/** Admin-only: one question of the bank, with image metadata (bytes are served separately). */
export type AdminQuestionRow = {
  id: string;
  round: number;
  type: QuestionType;
  position: number;
  prompt: string;
  explanation: string | null;
  correct_answer: BinarySlot | null;
  images: { id: string; position: number; is_ai: boolean; width: number; height: number }[];
};

/** Admin-only: when each player last pinged (heartbeat every 10 s; "online" = seen < 30 s). */
export type PresenceRow = { player_id: string; last_seen_at: Date };

export type LiveKind = "public" | "leaderboard" | "me" | "votes" | "game" | "questions" | "presence";
export type PlayerLiveKind = "public" | "leaderboard" | "me";
export type AdminLiveKind = "public" | "leaderboard" | "votes" | "game" | "questions" | "presence";
