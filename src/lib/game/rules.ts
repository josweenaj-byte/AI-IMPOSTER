/**
 * Pure game rules: no database, no clock, no randomness of their own. Shared by the engine
 * (server) and the UI (client), and unit-tested in tests/unit/rules.test.ts.
 */
import { FINALIST_COUNT, type GameSettings, type LeaderboardRow, type Phase, type RankedRow, type Round } from "./types";

export const ANSWER_GRACE_MS = 750;
export const PRESENCE_WINDOW_MS = 30_000;
export const NAME_MAX = 24;
/** Reveal hold in an auto-run round. At least 1 s: 0 skipped straight past the reveal. */
export const AUTO_ADVANCE_MIN_SEC = 1;
export const AUTO_ADVANCE_MAX_SEC = 15;

export const DEFAULT_SETTINGS: GameSettings = {
  finalistCount: 5,
  roundTimers: { "1": 25, "2": 30, "3": 35, "4": 30 },
  roundPoints: { "1": 100, "2": 150, "3": 200, "4": 250 },
  speedBonusMax: { "1": 0, "2": 0, "3": 0, "4": 150 },
  finaleResetScores: false,
  mirrorImagesToPlayers: false,
  autoRevealOnTimeout: true,
  autoAdvanceDelaySec: 3,
  fastAdvanceWhenAllAnswered: true,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : fallback);

/** Merges a partial (possibly untrusted) settings object over `base`, clamping every value. */
export function normalizeSettings(partial: unknown, base: GameSettings = DEFAULT_SETTINGS): GameSettings {
  const p = (partial && typeof partial === "object" ? partial : {}) as Record<string, unknown>;
  const perRound = (key: "roundTimers" | "roundPoints" | "speedBonusMax", lo: number, hi: number) => {
    const src = (p[key] && typeof p[key] === "object" ? p[key] : {}) as Record<string, unknown>;
    const out = { ...base[key] };
    for (const r of ["1", "2", "3", "4"] as const) {
      if (src[r] !== undefined) out[r] = Math.round(clamp(num(src[r], base[key][r]), lo, hi));
    }
    return out;
  };
  const bool = (key: keyof GameSettings) => (typeof p[key] === "boolean" ? (p[key] as boolean) : (base[key] as boolean));
  return {
    // Fixed at the top 5: older games saved with 4 read as 5.
    finalistCount: FINALIST_COUNT,
    roundTimers: perRound("roundTimers", 5, 120),
    roundPoints: perRound("roundPoints", 10, 10_000),
    speedBonusMax: perRound("speedBonusMax", 0, 10_000),
    finaleResetScores: bool("finaleResetScores"),
    mirrorImagesToPlayers: bool("mirrorImagesToPlayers"),
    autoRevealOnTimeout: bool("autoRevealOnTimeout"),
    autoAdvanceDelaySec:
      p.autoAdvanceDelaySec === undefined
        ? clamp(base.autoAdvanceDelaySec, AUTO_ADVANCE_MIN_SEC, AUTO_ADVANCE_MAX_SEC)
        : Math.round(clamp(num(p.autoAdvanceDelaySec, base.autoAdvanceDelaySec), AUTO_ADVANCE_MIN_SEC, AUTO_ADVANCE_MAX_SEC)),
    fastAdvanceWhenAllAnswered: bool("fastAdvanceWhenAllAnswered"),
  };
}

/** Points for one answer: base plus a speed bonus that shrinks linearly to 0 at the buzzer. */
export function pointsFor({
  round,
  correct,
  responseMs,
  durationMs,
  settings,
}: {
  round: Round;
  correct: boolean;
  responseMs: number;
  durationMs: number;
  settings: GameSettings;
}): number {
  if (!correct) return 0;
  const r = String(round) as "1" | "2" | "3" | "4";
  const base = settings.roundPoints[r];
  const bonusMax = settings.speedBonusMax[r];
  const ratio = durationMs > 0 ? clamp((durationMs - responseMs) / durationMs, 0, 1) : 0;
  return base + Math.round(bonusMax * ratio);
}

/**
 * Leaderboard order: score desc, correct answers desc, total response time asc (players who never
 * answered go last on this key), join time asc.
 */
export function rankPlayers(players: readonly LeaderboardRow[], { useFinaleScore = false } = {}): RankedRow[] {
  const time = (p: LeaderboardRow) => (p.total_answered > 0 ? p.total_response_ms : Number.MAX_SAFE_INTEGER);
  return players
    .map((p) => ({ ...p, display_score: useFinaleScore ? p.finale_score : p.score }))
    .sort(
      (a, b) =>
        b.display_score - a.display_score ||
        b.correct_count - a.correct_count ||
        time(a) - time(b) ||
        new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime(),
    )
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

/** Use finale-only scores on the leaderboard when the host chose "reset scores for the finale". */
export function usesFinaleScore(settings: Pick<GameSettings, "finaleResetScores">, phase: Phase, round: number): boolean {
  return settings.finaleResetScores && (round === 4 || phase === "FINALE_PODIUM");
}

/**
 * Fisher–Yates over the question's images. `randomInt(maxExclusive)` is injected so the server can
 * use crypto.randomInt and tests can be deterministic.
 */
export function shuffleSlots<T extends { id: string; is_ai: boolean }>(
  images: readonly T[],
  randomInt: (maxExclusive: number) => number,
): { slots: { slot: PickSlotLetter; imageId: string }[]; correctSlot: string } {
  const arr = [...images];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const slots = arr.map((img, i) => ({ slot: PICK_LETTERS[i], imageId: img.id }));
  // Every AI image's slot, in slot order ("AC"); "" when none of them is AI.
  const correctSlot = slots.filter((_, i) => arr[i].is_ai).map((s) => s.slot).join("");
  return { slots, correctSlot };
}

/** Whether an answer submitted at `now` still counts. */
export function isAnswerOpen({
  phase,
  timerExpired,
  endsAt,
  now,
}: {
  phase: Phase;
  timerExpired: boolean;
  endsAt: Date | number | null;
  now: number;
}): boolean {
  if (phase !== "QUESTION" || timerExpired || endsAt === null) return false;
  return now <= new Date(endsAt).getTime() + ANSWER_GRACE_MS;
}

/** Next phase once the last question of a round is revealed in an auto-run round. */
export function finishPhaseFor(round: number): "LEADERBOARD" | "FINALE_PODIUM" {
  return round === 4 ? "FINALE_PODIUM" : "LEADERBOARD";
}

/**
 * Invisible code points: zero-width spaces/joiners, bidi marks and overrides (U+200E/F, U+202A–E,
 * U+2066–9, U+061C), BOM, soft hyphen, variation selectors, Hangul fillers… (Unicode
 * Default_Ignorable_Code_Point), plus control characters.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}]/gu;
/** Bidi controls and zero-width spaces only: dropped from display names (ZWJ / VS kept for emoji). */
const DISPLAY_STRIP = /[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu;

/**
 * Normalised, comparison-safe name key: NFKC (width, ligatures, compatibility forms), invisible
 * characters removed, whitespace collapsed, case folded. "Ana", "ＡＮＡ" and "A\u200Bna" share a key.
 */
export function nameKey(name: string): string {
  return name.normalize("NFKC").replace(INVISIBLE, "").trim().replace(/\s+/g, " ").toLowerCase().normalize("NFKC");
}

export function cleanName(name: string): string {
  return name.normalize("NFKC").replace(DISPLAY_STRIP, "").trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
}

/**
 * Who stands on the podium: the finalists, in leaderboard order (the board is already ranked by
 * finale score when the finale is played). Falls back to everyone if nobody was qualified.
 * Shared by the phone and the projector so both always show the same winners.
 */
export function podiumPool<T extends { qualified: boolean }>(board: T[]): T[] {
  const finalists = board.filter((p) => p.qualified);
  return finalists.length ? finalists : board;
}

/**
 * The console runs one game. When the database holds several (old rehearsals, test runs), the host
 * lands on the newest real event, else the newest game of any kind. `games` is newest first.
 */
export function mainGameOf<T extends { rehearsal: boolean }>(games: readonly T[]): T | null {
  return games.find((g) => !g.rehearsal) ?? games[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Several AI images per question, and fair minus points
// (docs/superpowers/specs/2026-12-16-multi-ai-scoring-design.md)
// ---------------------------------------------------------------------------------------------

export const PICK_LETTERS = ["A", "B", "C", "D"] as const;
export type PickSlotLetter = (typeof PICK_LETTERS)[number];

/**
 * A multi-image answer in its one canonical form: the tapped slots, sorted, each once ("CA" →
 * "AC"; "" means "none of these"). Null when it isn't a set of A–D slots.
 */
export function canonicalPicks(choice: string): string | null {
  if (!/^[A-D]{0,4}$/.test(choice)) return null;
  const letters = [...new Set(choice.split(""))].sort();
  if (letters.length !== choice.length) return null;
  return letters.join("");
}

/** The slots in a canonical pick string ("AC" → ["A", "C"]). */
export function picksOf(s: string | null | undefined): PickSlotLetter[] {
  return (s ?? "").split("").filter((c): c is PickSlotLetter => (PICK_LETTERS as readonly string[]).includes(c));
}

/** Whether `slot` is one of a multi-image question's AI slots. */
export function isAiSlot(correct: string | null | undefined, slot: string): boolean {
  return slot.length === 1 && picksOf(correct).includes(slot as PickSlotLetter);
}

/**
 * The fair share of the round's points for a set of picks, before any speed bonus: from -1 to +1.
 * `n` images, `ai` of them AI; the player caught `caught` AI images and flagged `flagged` real ones.
 * Random guessing averages 0 in every case; tapping all or none scores 0 when both kinds are present.
 */
export function pickShare({ n, ai, caught, flagged }: { n: number; ai: number; caught: number; flagged: number }): number {
  if (n <= 0) return 0;
  if (ai <= 0) return 1 - (2 * flagged) / n;
  if (ai >= n) return (2 * caught) / n - 1;
  return caught / ai - flagged / (n - ai);
}

/**
 * Points for one answer, minus points included. A single image (binary) is the one-image case:
 * right is +points (plus the speed bonus), wrong is -points. A multi-image answer earns its fair
 * share (pickShare); the speed bonus only for an exactly right one. `exact` drives the stats
 * (correct count, streak, the reveal's tick).
 */
export function scoreAnswer({
  round,
  type,
  choice,
  correct,
  optionCount,
  responseMs,
  durationMs,
  settings,
}: {
  round: Round;
  type: "binary" | "pick_ai";
  choice: string;
  correct: string;
  optionCount: number;
  responseMs: number;
  durationMs: number;
  settings: GameSettings;
}): { points: number; exact: boolean } {
  const r = String(round) as "1" | "2" | "3" | "4";
  const base = settings.roundPoints[r];
  const bonus = () => {
    const ratio = durationMs > 0 ? clamp((durationMs - responseMs) / durationMs, 0, 1) : 0;
    return Math.round(settings.speedBonusMax[r] * ratio);
  };
  if (type === "binary") {
    const exact = choice === correct;
    return { points: exact ? base + bonus() : -base, exact };
  }
  const picked = new Set(picksOf(choice));
  const ai = new Set(picksOf(correct));
  const caught = [...picked].filter((s) => ai.has(s)).length;
  const flagged = picked.size - caught;
  const exact = caught === ai.size && flagged === 0;
  const share = pickShare({ n: optionCount, ai: ai.size, caught, flagged });
  // + 0 turns a -0 into 0.
  return { points: Math.round(base * share) + 0 + (exact ? bonus() : 0), exact };
}

/** Whether `choice` answers the running question: one of its options, or (pick) a set of them. */
export function validChoice(type: string | null, options: readonly { slot: string }[], choice: string): boolean {
  if (type === "pick_ai") {
    const canon = canonicalPicks(choice);
    return canon === choice && picksOf(choice).every((s) => options.some((o) => o.slot === s));
  }
  return options.some((o) => o.slot === choice);
}
