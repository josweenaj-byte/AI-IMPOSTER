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

export type GameSettings = {
  finalistCount: 4 | 5;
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
  reveal: { correctSlot: Slot; voteCounts: Record<string, number>; explanation: string | null } | null;
  progress: { totals: Record<string, number>; completed: Record<string, number> };
  public_settings: Pick<GameSettings, "finalistCount" | "finaleResetScores" | "mirrorImagesToPlayers">;
  answered_count: number;
  eligible_count: number;
  player_count: number;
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
  answer_choice: Slot | null;
  answer_is_correct: boolean | null;
  answer_points: number | null;
  answer_question_id: string | null;
};

/** Admin-only live vote split for the running question. */
export type VoteRow = { choice: Slot; votes: number };

export type ApiError = { error: { code: string; message: string } };
