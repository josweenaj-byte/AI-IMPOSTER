import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RevealScreen, revealOutcome } from "@/components/player/RevealScreen";
import type { MeRow, PublicStateRow } from "@/lib/game/types";

describe("revealOutcome", () => {
  const base = { spectator: false, choice: null, correct: null, serverIsCorrect: null } as const;

  it("decides from the public correct slot before the me row is scored", () => {
    // The reveal row lands first: is_correct is still null (or stale false) on `me`.
    expect(revealOutcome({ ...base, choice: "B", correct: "B", serverIsCorrect: null })).toBe("right");
    expect(revealOutcome({ ...base, choice: "B", correct: "B", serverIsCorrect: false })).toBe("right");
    expect(revealOutcome({ ...base, choice: "A", correct: "B", serverIsCorrect: null })).toBe("wrong");
  });

  it("compares binary rounds the same way", () => {
    expect(revealOutcome({ ...base, choice: "AI", correct: "AI" })).toBe("right");
    expect(revealOutcome({ ...base, choice: "HUMAN", correct: "AI" })).toBe("wrong");
  });

  it("covers spectators, no answer and a missing reveal", () => {
    expect(revealOutcome({ ...base, spectator: true, choice: "AI", correct: "AI" })).toBe("watching");
    expect(revealOutcome({ ...base, correct: "AI" })).toBe("missed");
    expect(revealOutcome({ ...base, choice: "AI" })).toBe("checking");
    expect(revealOutcome({ ...base, choice: "AI", serverIsCorrect: true })).toBe("right");
  });
});

describe("<RevealScreen>", () => {
  const state = {
    id: "g1",
    code: "ABC123",
    name: "Test",
    rehearsal: true,
    phase: "REVEAL",
    current_round: 1,
    active_question_id: "q1",
    active_type: "binary",
    active_prompt: null,
    active_options: [{ slot: "HUMAN" }, { slot: "AI" }],
    question_started_at: new Date(0),
    question_ends_at: new Date(20_000),
    question_duration_sec: 20,
    timer_expired: true,
    auto_run: false,
    auto_next_at: null,
    reveal: { correctSlot: "AI", voteCounts: { AI: 1 }, explanation: null },
    progress: { totals: { "1": 4 }, completed: { "1": 1 } },
    public_settings: { finalistCount: 5, finaleResetScores: false, mirrorImagesToPlayers: false },
    answered_count: 1,
    eligible_count: 1,
    player_count: 1,
    version: 1,
  } satisfies PublicStateRow;
  const me = {
    id: "p1",
    name: "Nila",
    avatar: "tide",
    score: 0,
    finale_score: 0,
    correct_count: 0,
    total_answered: 0,
    streak: 0,
    total_response_ms: 0,
    qualified: false,
    joined_at: new Date(0),
    answer_choice: "AI",
    answer_is_correct: null,
    answer_points: null,
    answer_question_id: "q1",
  } satisfies MeRow;

  afterEach(cleanup);

  it("says right at once and holds the points until the scored row lands", () => {
    const { rerender, container } = render(<RevealScreen code="ABC123" state={state} me={me} spectator={false} watermark="Nila" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Sharp/);
    expect(container.textContent).not.toMatch(/fooled/);
    expect(container.textContent).toMatch(/Adding up your points/);

    rerender(
      <RevealScreen code="ABC123" state={state} me={{ ...me, answer_is_correct: true, answer_points: 120 }} spectator={false} watermark="Nila" />,
    );
    expect(container.textContent).not.toMatch(/Adding up/);
    expect(container.textContent).toMatch(/points/);
  });

  it("uses the phone's own accepted answer when the me row is a beat behind", () => {
    const stale = { ...me, answer_choice: null, answer_question_id: "q0" };
    render(
      <RevealScreen code="ABC123" state={state} me={stale} localPick={{ qid: "q1", choice: "AI" }} spectator={false} watermark="Nila" />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Sharp/);
  });
});
