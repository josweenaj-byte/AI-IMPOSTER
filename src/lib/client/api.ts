/**
 * Typed fetch helpers for the UI (browser-safe: no server imports). Every helper throws
 * `ApiError {status, code, message}` on a non-2xx answer; show `message` to people, branch on `code`.
 *
 * Players (token = value from joinGame, kept by usePlayerSession):
 *   joinGame(code, {name, avatar, token?})  -> {token, gameId, rejoined, player:{id,name,avatar}}
 *       codes: GAME_NOT_FOUND 404, NAME_REQUIRED/AVATAR_REQUIRED 400, NAME_IN_USE 409 (that name was
 *       active < 30 s ago), NAME_TAKEN 409 (name exists; only its token can rejoin),
 *       GAME_FINISHED 409, TOO_MANY_JOINS 429
 *   submitAnswer(code, token, choice)       -> {choice, responseMs, duplicate}
 *       choice: "A"|"B"|"C"|"D" (pick rounds) or "AI"|"HUMAN" (binary rounds). First answer locks
 *       (duplicate=true returns the kept one). codes: ANSWER_CLOSED 409, NOT_FINALIST 403,
 *       INVALID_CHOICE 400, PLAYER_UNKNOWN / PLAYER_TOKEN_INVALID 401 (kicked: clear the token)
 *   sendHeartbeat(code, token)              -> void   (useGameLive already does this every 10 s)
 *   requestTick(code)                       -> {advanced, phase} (useGameLive already does this; 429 TOO_MANY_TICKS)
 *   getGameState(code, token?)              -> {public, leaderboard, me} (Dates revived); 404 = no such game
 *   getServerTime()                         -> epoch ms of the server clock
 *   imageSlots(state)                       -> slots that have an image: ["A"] for binary, else option slots
 *   questionImageUrl(code, state, slot)     -> URL for <ProtectedImage src>, or null when not showable
 *
 * Admin (cookie session; 401 UNAUTHENTICATED when signed out):
 *   adminLogin(username, password) / adminLogout()     (429 TOO_MANY_ATTEMPTS after 10 tries / 10 min per IP+username)
 *   listGames() -> GameSummary[]          createGame({name, rehearsal?}) -> {id, code, name, rehearsal}
 *   getAdminGame(id) -> AdminGameRow      updateGame(id, {name?, rehearsal?, settings?}) -> AdminGameRow
 *   deleteGame(id)
 *   adminAction(id, AdminAction, {expect?})  start_round | start_question | next_question | stop_auto | reveal |
 *                                         skip | show_leaderboard | qualify | toggle_finalist | podium |
 *                                         lobby | reset | kick (see the AdminAction type)
 *       expect {phase, questionId}: 409 STALE_STATE when the game no longer matches (re-read, retry).
 *       qualify: 409 FINALE_PLAYED once a finale question has been revealed (reset to re-qualify).
 *   listQuestions(id) -> AdminQuestionRow[]
 *   createQuestion(id, {round, prompt?, explanation?, correctAnswer?, aiIndexes?, aiIndex?, images: Blob[]})
 *       rounds 1/4: one image + correctAnswer "AI"|"HUMAN"; round 2: two images, round 3: four, + aiIndexes
 *       (any number of AI images, none included; aiIndex is the older single-AI form)
 *   reorderQuestions(id, round, orderedIds)   deleteQuestion(id, questionId)
 *   copyQuestions(id, fromGameId) -> {copied}
 *   getAdminState(id) -> {public, leaderboard, votes, game, presence}
 *   adminImageUrl(imageId) -> thumbnail URL (admin cookie required)
 */
import type {
  AdminGameRow,
  AdminQuestionRow,
  FINALIST_COUNT,
  GameSettings,
  LeaderboardRow,
  MeRow,
  Phase,
  PresenceRow,
  PublicStateRow,
  VoteRow,
} from "../game/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = { method?: string; body?: unknown; token?: string | null; signal?: AbortSignal };

export async function apiFetch<T>(path: string, { method = "GET", body, token, signal }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: payload, cache: "no-store", credentials: "same-origin", signal });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection.");
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, e?.code ?? "HTTP_" + res.status, e?.message ?? "Something went wrong.");
  }
  return data as T;
}

// ---------------------------------------------------------------------------------------------
// Row revival (JSON turns Dates into strings; live rows already have Dates)
// ---------------------------------------------------------------------------------------------

const toDate = (v: unknown): Date | null => (v === null || v === undefined ? null : v instanceof Date ? v : new Date(v as string));

export function revivePublicState(row: PublicStateRow | null): PublicStateRow | null {
  if (!row) return null;
  return {
    ...row,
    question_started_at: toDate(row.question_started_at),
    question_ends_at: toDate(row.question_ends_at),
    auto_next_at: toDate(row.auto_next_at),
  };
}
export function reviveLeaderboardRow<T extends LeaderboardRow>(row: T): T {
  return { ...row, joined_at: toDate(row.joined_at) as Date };
}
export function revivePresence(row: PresenceRow): PresenceRow {
  return { ...row, last_seen_at: toDate(row.last_seen_at) as Date };
}
export function reviveAdminGame(row: AdminGameRow | null): AdminGameRow | null {
  if (!row) return null;
  return { ...row, ...(revivePublicState(row) as PublicStateRow), created_at: toDate(row.created_at) as Date } as AdminGameRow;
}

// ---------------------------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------------------------

export type JoinResponse = { token: string; gameId: string; rejoined: boolean; player: { id: string; name: string; avatar: string } };

export function joinGame(code: string, input: { name?: string; avatar?: string; token?: string | null }): Promise<JoinResponse> {
  return apiFetch(`/api/games/${encodeURIComponent(code)}/join`, {
    method: "POST",
    body: { name: input.name, avatar: input.avatar, token: input.token ?? undefined },
  });
}

/** `choice`: "AI" | "HUMAN", or for several pictures the slots marked AI ("AC", "" for none). */
export async function submitAnswer(code: string, token: string, choice: string): Promise<{ choice: string; responseMs: number; duplicate: boolean }> {
  const res = await apiFetch<{ answer: { choice: string; responseMs: number; duplicate: boolean } }>(
    `/api/games/${encodeURIComponent(code)}/answer`,
    { method: "POST", body: { choice }, token },
  );
  return res.answer;
}

export async function sendHeartbeat(code: string, token: string): Promise<void> {
  await apiFetch(`/api/games/${encodeURIComponent(code)}/heartbeat`, { method: "POST", token });
}

export function requestTick(code: string): Promise<{ advanced: boolean; phase: Phase }> {
  return apiFetch(`/api/games/${encodeURIComponent(code)}/tick`, { method: "POST" });
}

export type GameStatePayload = { public: PublicStateRow | null; leaderboard: LeaderboardRow[]; me: MeRow | null };

export async function getGameState(code: string, token?: string | null, signal?: AbortSignal): Promise<GameStatePayload> {
  const res = await apiFetch<GameStatePayload>(`/api/games/${encodeURIComponent(code)}/state`, { token, signal });
  return {
    public: revivePublicState(res.public),
    leaderboard: res.leaderboard.map(reviveLeaderboardRow),
    me: res.me ? reviveLeaderboardRow(res.me) : null,
  };
}

export async function getServerTime(): Promise<number> {
  return (await apiFetch<{ now: number }>("/api/time")).now;
}

/** Slots that have an image for the running question: ["A"] for a binary question, else the option slots. */
export function imageSlots(state: Pick<PublicStateRow, "active_type" | "active_options"> | null): ("A" | "B" | "C" | "D")[] {
  if (!state?.active_type) return [];
  if (state.active_type === "binary") return ["A"];
  return state.active_options.map((o) => o.slot).filter((s): s is "A" | "B" | "C" | "D" => ["A", "B", "C", "D"].includes(s));
}

/**
 * Image URL for one slot of the running question, or null outside QUESTION/REVEAL. Includes the
 * question start time so a re-run (slots reshuffled) never reuses a cached picture.
 */
export function questionImageUrl(
  code: string,
  state: Pick<PublicStateRow, "phase" | "active_question_id" | "question_started_at"> | null,
  slot: string,
): string | null {
  if (!state?.active_question_id || (state.phase !== "QUESTION" && state.phase !== "REVEAL")) return null;
  const v = state.question_started_at ? new Date(state.question_started_at).getTime() : 0;
  return `/api/games/${encodeURIComponent(code)}/img/${state.active_question_id}/${slot}?v=${v}`;
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

export type GameSummary = {
  id: string;
  code: string;
  name: string;
  rehearsal: boolean;
  phase: Phase;
  current_round: number;
  created_at: string;
  player_count: number;
  question_count: number;
};

export type AdminAction =
  | { action: "start_round"; round: 1 | 2 | 3 | 4 }
  | { action: "start_question"; questionId: string }
  | { action: "next_question" }
  | { action: "stop_auto" }
  | { action: "reveal" }
  | { action: "skip" }
  | { action: "show_leaderboard" }
  | { action: "qualify"; count?: typeof FINALIST_COUNT }
  | { action: "toggle_finalist"; playerId: string }
  | { action: "podium" }
  | { action: "lobby" }
  | { action: "reset"; keepPlayers?: boolean }
  | { action: "kick"; playerId: string };

export function adminLogin(username: string, password: string): Promise<{ ok: true; username: string }> {
  return apiFetch("/api/admin/login", { method: "POST", body: { username, password } });
}

export async function adminLogout(): Promise<void> {
  await apiFetch("/api/admin/logout", { method: "POST" });
}

export async function listGames(): Promise<GameSummary[]> {
  return (await apiFetch<{ games: GameSummary[] }>("/api/admin/games")).games;
}

export async function createGame(input: { name: string; rehearsal?: boolean }): Promise<{ id: string; code: string; name: string; rehearsal: boolean }> {
  return (await apiFetch<{ game: { id: string; code: string; name: string; rehearsal: boolean } }>("/api/admin/games", { method: "POST", body: input })).game;
}

export async function getAdminGame(id: string): Promise<AdminGameRow> {
  return reviveAdminGame((await apiFetch<{ game: AdminGameRow }>(`/api/admin/games/${id}`)).game) as AdminGameRow;
}

export type SettingsPatch = Partial<Omit<GameSettings, "roundTimers" | "roundPoints" | "speedBonusMax">> & {
  roundTimers?: Partial<GameSettings["roundTimers"]>;
  roundPoints?: Partial<GameSettings["roundPoints"]>;
  speedBonusMax?: Partial<GameSettings["speedBonusMax"]>;
};

export async function updateGame(id: string, patch: { name?: string; rehearsal?: boolean; settings?: SettingsPatch }): Promise<AdminGameRow> {
  return reviveAdminGame((await apiFetch<{ game: AdminGameRow }>(`/api/admin/games/${id}`, { method: "PATCH", body: patch })).game) as AdminGameRow;
}

export async function deleteGame(id: string): Promise<void> {
  await apiFetch(`/api/admin/games/${id}`, { method: "DELETE" });
}

/** What the host's screen showed when they pressed the button (see adminAction). */
export type ExpectedState = { phase: Phase; questionId: string | null };

/**
 * Runs a host action. Pass `opts.expect` (the phase and active question the console is showing) and
 * the server refuses with 409 STALE_STATE if the game has moved on in the meantime (an auto-advance,
 * another tab), so a late click never acts on a state the host didn't see.
 */
export async function adminAction(
  id: string,
  action: AdminAction,
  opts?: { expect?: ExpectedState },
): Promise<{ ok: true; qualified?: boolean }> {
  return apiFetch(`/api/admin/games/${id}/actions`, { method: "POST", body: opts?.expect ? { ...action, expect: opts.expect } : action });
}

export async function listQuestions(id: string): Promise<AdminQuestionRow[]> {
  return (await apiFetch<{ questions: AdminQuestionRow[] }>(`/api/admin/games/${id}/questions`)).questions;
}

export type NewQuestion = {
  round: 1 | 2 | 3 | 4;
  prompt?: string;
  explanation?: string;
  /** Rounds 1 and 4. */
  correctAnswer?: "AI" | "HUMAN";
  /** Rounds 2 and 3: indexes into `images` of every AI image; empty means none is AI. */
  aiIndexes?: number[];
  /** Rounds 2 and 3, older form: index of the one AI image. Ignored when `aiIndexes` is given. */
  aiIndex?: number;
  /** Already downscaled in the browser (≤1600 px, WebP) to stay under Vercel's 4.5 MB body limit. */
  images: Blob[];
};

export async function createQuestion(id: string, q: NewQuestion): Promise<{ id: string }> {
  const form = new FormData();
  form.set("round", String(q.round));
  if (q.prompt) form.set("prompt", q.prompt);
  if (q.explanation) form.set("explanation", q.explanation);
  if (q.correctAnswer) form.set("correctAnswer", q.correctAnswer);
  if (q.aiIndexes) form.set("aiIndexes", q.aiIndexes.length ? q.aiIndexes.join(",") : "none");
  else if (q.aiIndex !== undefined) form.set("aiIndex", String(q.aiIndex));
  q.images.forEach((img, i) => form.append("images", img, `image-${i}.webp`));
  return (await apiFetch<{ question: { id: string } }>(`/api/admin/games/${id}/questions`, { method: "POST", body: form })).question;
}

export async function reorderQuestions(id: string, round: 1 | 2 | 3 | 4, order: string[]): Promise<void> {
  await apiFetch(`/api/admin/games/${id}/questions`, { method: "PATCH", body: { round, order } });
}

export async function deleteQuestion(id: string, questionId: string): Promise<void> {
  await apiFetch(`/api/admin/games/${id}/questions/${questionId}`, { method: "DELETE" });
}

export function copyQuestions(id: string, fromGameId: string): Promise<{ copied: number }> {
  return apiFetch(`/api/admin/games/${id}/copy-questions`, { method: "POST", body: { fromGameId } });
}

export type AdminStatePayload = {
  public: PublicStateRow | null;
  leaderboard: LeaderboardRow[];
  votes: VoteRow[];
  game: AdminGameRow | null;
  presence: PresenceRow[];
};

export async function getAdminState(id: string, signal?: AbortSignal): Promise<AdminStatePayload> {
  const res = await apiFetch<AdminStatePayload>(`/api/admin/games/${id}/state`, { signal });
  return {
    public: revivePublicState(res.public),
    leaderboard: res.leaderboard.map(reviveLeaderboardRow),
    votes: res.votes,
    game: reviveAdminGame(res.game),
    presence: res.presence.map(revivePresence),
  };
}

export function adminImageUrl(imageId: string): string {
  return `/api/admin/images/${imageId}`;
}
