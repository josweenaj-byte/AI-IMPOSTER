import type { Phase, QuestionType, Round } from "@/lib/game/types";

/** Copy shared by every admin screen. */

export const ROUND_META: Record<Round, { name: string; detail: string }> = {
  1: { name: "AI or human", detail: "One image: AI or human" },
  2: { name: "Two-up", detail: "Spot the AI among 2" },
  3: { name: "Four-up", detail: "Spot the AI among 4" },
  4: { name: "Finale", detail: "Finalists only, speed bonus" },
};

export const PHASE_LABEL: Record<Phase, string> = {
  LOBBY: "Lobby",
  QUESTION: "Question live",
  REVEAL: "Reveal",
  LEADERBOARD: "Leaderboard",
  QUALIFICATION: "Qualification",
  FINALE_PODIUM: "Podium",
};

/** Same defaults the engine applies when the prompt is left empty. */
export const DEFAULT_PROMPTS: Record<QuestionType, string> = {
  binary: "AI-generated or made by a human?",
  pick_ai: "Tap every imposter image (made by AI), then submit. There may be more than one, or none.",
};

export const SLOT_LABEL: Record<string, string> = { AI: "AI", HUMAN: "Human", A: "A", B: "B", C: "C", D: "D" };

export const asRound = (n: number): Round => (n === 2 || n === 3 || n === 4 ? n : 1);

const num = new Intl.NumberFormat("en-IN");
export const fmt = (n: number) => num.format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/** "1.4 s" average response time, or an en dash when nothing was answered. */
export function avgSeconds(totalMs: number, answered: number) {
  if (!answered) return "–";
  return `${(totalMs / answered / 1000).toFixed(1)} s`;
}

/** "3 min ago", "just now", from epoch ms. */
export function ago(then: number, now: number) {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
