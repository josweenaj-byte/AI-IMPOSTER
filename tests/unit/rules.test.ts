// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  cleanName,
  DEFAULT_SETTINGS,
  canonicalPicks,
  isAiSlot,
  isAnswerOpen,
  pickShare,
  picksOf,
  scoreAnswer,
  mainGameOf,
  nameKey,
  normalizeSettings,
  pointsFor,
  rankPlayers,
  shuffleSlots,
} from "@/lib/game/rules";
import type { LeaderboardRow } from "@/lib/game/types";

const row = (over: Partial<LeaderboardRow>): LeaderboardRow => ({
  id: over.id ?? "p",
  name: "x",
  avatar: "a",
  score: 0,
  finale_score: 0,
  correct_count: 0,
  total_answered: 0,
  streak: 0,
  total_response_ms: 0,
  qualified: false,
  joined_at: new Date(0),
  ...over,
});

describe("pointsFor", () => {
  const s = DEFAULT_SETTINGS;
  it("gives round 4 base + full bonus at 0 ms", () => {
    expect(pointsFor({ round: 4, correct: true, responseMs: 0, durationMs: 30_000, settings: s })).toBe(400);
  });
  it("halves the bonus at half time", () => {
    expect(pointsFor({ round: 4, correct: true, responseMs: 15_000, durationMs: 30_000, settings: s })).toBe(325);
  });
  it("gives base only after the buzzer and no bonus in rounds 1-3", () => {
    expect(pointsFor({ round: 4, correct: true, responseMs: 30_500, durationMs: 30_000, settings: s })).toBe(250);
    expect(pointsFor({ round: 2, correct: true, responseMs: 1, durationMs: 30_000, settings: s })).toBe(150);
  });
  it("gives 0 for a wrong answer", () => {
    expect(pointsFor({ round: 4, correct: false, responseMs: 0, durationMs: 30_000, settings: s })).toBe(0);
  });
});

describe("rankPlayers", () => {
  it("orders by score, then correct, then response time, then join time", () => {
    const ranked = rankPlayers([
      row({ id: "late", score: 100, correct_count: 1, total_answered: 1, total_response_ms: 900, joined_at: new Date(5) }),
      row({ id: "fast", score: 100, correct_count: 1, total_answered: 1, total_response_ms: 300, joined_at: new Date(9) }),
      row({ id: "top", score: 200 }),
      row({ id: "more", score: 100, correct_count: 2, total_answered: 2, total_response_ms: 5000 }),
      row({ id: "early", score: 100, correct_count: 1, total_answered: 1, total_response_ms: 900, joined_at: new Date(1) }),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["top", "more", "fast", "early", "late"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
  });
  it("puts players who never answered after those who did on the time key", () => {
    const ranked = rankPlayers([
      row({ id: "none", score: 0, total_answered: 0, joined_at: new Date(0) }),
      row({ id: "slow", score: 0, total_answered: 1, total_response_ms: 20_000, joined_at: new Date(9) }),
    ]);
    expect(ranked[0].id).toBe("slow");
  });
  it("can rank by finale score", () => {
    const ranked = rankPlayers([row({ id: "a", score: 999, finale_score: 0 }), row({ id: "b", score: 1, finale_score: 50 })], {
      useFinaleScore: true,
    });
    expect(ranked[0].id).toBe("b");
    expect(ranked[0].display_score).toBe(50);
  });
});

describe("shuffleSlots", () => {
  const imgs = [
    { id: "h1", is_ai: false },
    { id: "ai", is_ai: true },
    { id: "h2", is_ai: false },
    { id: "h3", is_ai: false },
  ];
  it("is deterministic with an injected random source and points at the AI image", () => {
    const zero = () => 0;
    const a = shuffleSlots(imgs, zero);
    const b = shuffleSlots(imgs, zero);
    expect(a).toEqual(b);
    const aiSlot = a.slots.find((s) => s.imageId === "ai")!.slot;
    expect(a.correctSlot).toBe(aiSlot);
  });
  it("uses every image once", () => {
    const res = shuffleSlots(imgs, (n) => n - 1);
    expect(res.slots.map((s) => s.imageId).sort()).toEqual(["ai", "h1", "h2", "h3"]);
    expect(res.slots.map((s) => s.slot)).toEqual(["A", "B", "C", "D"]);
  });
  it("spreads the AI image over all slots", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(shuffleSlots(imgs, (n) => Math.floor(Math.random() * n)).correctSlot);
    expect(seen).toEqual(new Set(["A", "B", "C", "D"]));
  });
  it("allows a question with no AI image (an empty answer set)", () => {
    expect(shuffleSlots([{ id: "x", is_ai: false }], () => 0).correctSlot).toBe("");
  });
});

describe("isAnswerOpen", () => {
  const endsAt = 10_000;
  it("accepts up to 750 ms after the buzzer and rejects at 751 ms", () => {
    expect(isAnswerOpen({ phase: "QUESTION", timerExpired: false, endsAt, now: 10_750 })).toBe(true);
    expect(isAnswerOpen({ phase: "QUESTION", timerExpired: false, endsAt, now: 10_751 })).toBe(false);
  });
  it("rejects once expired or outside a question", () => {
    expect(isAnswerOpen({ phase: "QUESTION", timerExpired: true, endsAt, now: 1 })).toBe(false);
    expect(isAnswerOpen({ phase: "REVEAL", timerExpired: false, endsAt, now: 1 })).toBe(false);
  });
});

describe("normalizeSettings", () => {
  it("clamps every value and keeps defaults for missing keys", () => {
    const s = normalizeSettings({
      finalistCount: 7,
      roundTimers: { "1": 1, "3": 999 },
      roundPoints: { "2": -5 },
      autoAdvanceDelaySec: 99,
      mirrorImagesToPlayers: "yes",
    });
    expect(s.finalistCount).toBe(5);
    expect(s.roundTimers).toEqual({ "1": 5, "2": 30, "3": 120, "4": 30 });
    expect(s.roundPoints["2"]).toBe(10);
    expect(s.autoAdvanceDelaySec).toBe(15);
    expect(s.mirrorImagesToPlayers).toBe(false);
    // Always the top 5, even for a game saved with 4 before it was fixed.
    expect(normalizeSettings({ finalistCount: 4 }).finalistCount).toBe(5);
  });
  it("keeps the auto-advance reveal up for at least 1 s (0 used to skip the reveal)", () => {
    expect(normalizeSettings({ autoAdvanceDelaySec: 0 }).autoAdvanceDelaySec).toBe(1);
    expect(normalizeSettings({ autoAdvanceDelaySec: -3 }).autoAdvanceDelaySec).toBe(1);
    expect(normalizeSettings({ autoAdvanceDelaySec: 1 }).autoAdvanceDelaySec).toBe(1);
    // A stored 0 from before the change is clamped on read too.
    expect(normalizeSettings({}, { ...normalizeSettings({}), autoAdvanceDelaySec: 0 }).autoAdvanceDelaySec).toBe(1);
  });
});

describe("names", () => {
  it("normalises names for comparison and display", () => {
    expect(nameKey("  Agent   ZERO ")).toBe("agent zero");
    expect(nameKey("ＡＧＥＮＴ")).toBe("agent");
    expect(cleanName("  a\u0000b   c ")).toBe("ab c");
    expect(cleanName("x".repeat(40))).toHaveLength(24);
  });
  it("gives lookalike names with invisible or bidi characters the same key", () => {
    const key = nameKey("Ana");
    for (const lookalike of [
      "A\u200Bna", // zero-width space
      "An\u200Da", // zero-width joiner
      "\uFEFFAna", // BOM
      "Ana\u2060", // word joiner
      "\u202EAna\u202C", // right-to-left override … pop
      "\u2066Ana\u2069", // isolate
      "A\u200Ena\u200F", // LRM / RLM
      "An\u00ADa", // soft hyphen
      "Ana\uFE0F", // variation selector
      "ＡＮＡ", // fullwidth
      "  ana ",
    ]) {
      expect(nameKey(lookalike), JSON.stringify(lookalike)).toBe(key);
    }
    expect(nameKey("Anna")).not.toBe(key);
    // Display names lose bidi controls and zero-width spaces too.
    expect(cleanName("\u202EAna\u200B")).toBe("Ana");
  });
});

describe("mainGameOf", () => {
  it("picks the newest real event over newer rehearsals", () => {
    const games = [
      { id: "r2", rehearsal: true },
      { id: "e1", rehearsal: false },
      { id: "r1", rehearsal: true },
    ];
    expect(mainGameOf(games)?.id).toBe("e1");
  });
  it("falls back to the newest game when every game is a rehearsal", () => {
    expect(mainGameOf([{ id: "r2", rehearsal: true }, { id: "r1", rehearsal: true }])?.id).toBe("r2");
  });
  it("is null with no games", () => {
    expect(mainGameOf([])).toBeNull();
  });
});

describe("several AI images: picks and fair scoring", () => {
  const settings = normalizeSettings({
    roundPoints: { "1": 100, "2": 100, "3": 100, "4": 100 },
    speedBonusMax: { "1": 50, "2": 50, "3": 50, "4": 50 },
  });
  // Answered at the buzzer: no speed bonus, so the share is easy to read.
  const late = { responseMs: 20_000, durationMs: 20_000, settings };
  const pick = (correct: string, choice: string, optionCount = 4) =>
    scoreAnswer({ round: 3, type: "pick_ai", choice, correct, optionCount, ...late });

  it("canonicalises picks and refuses anything else", () => {
    expect(canonicalPicks("CA")).toBe("AC");
    expect(canonicalPicks("")).toBe("");
    expect(canonicalPicks("AA")).toBeNull();
    expect(canonicalPicks("AE")).toBeNull();
    expect(canonicalPicks("AI")).toBeNull();
    expect(picksOf("BD")).toEqual(["B", "D"]);
    expect(isAiSlot("AC", "C")).toBe(true);
    expect(isAiSlot("AC", "B")).toBe(false);
  });

  it("scores the design's worked examples", () => {
    expect(pick("B", "B")).toEqual({ points: 100, exact: true });
    expect(pick("B", "BC")).toEqual({ points: 67, exact: false });
    expect(pick("B", "C")).toEqual({ points: -33, exact: false });
    expect(pick("AD", "A")).toEqual({ points: 50, exact: false });
    expect(pick("AD", "ABCD")).toEqual({ points: 0, exact: false });
    expect(pick("AD", "")).toEqual({ points: 0, exact: false });
    expect(pick("", "")).toEqual({ points: 100, exact: true });
    expect(pick("", "C")).toEqual({ points: 50, exact: false });
    expect(pick("", "ABCD")).toEqual({ points: -100, exact: false });
    expect(pick("ABCD", "")).toEqual({ points: -100, exact: false });
    expect(pick("ABCD", "ABCD")).toEqual({ points: 100, exact: true });
  });

  it("adds the speed bonus only to an exactly right answer", () => {
    const fast = { responseMs: 0, durationMs: 20_000, settings };
    expect(scoreAnswer({ round: 2, type: "pick_ai", choice: "A", correct: "A", optionCount: 2, ...fast }).points).toBe(150);
    expect(scoreAnswer({ round: 3, type: "pick_ai", choice: "AB", correct: "A", optionCount: 4, ...fast }).points).toBe(67);
  });

  it("a single image: right is +points, wrong is minus the same", () => {
    const one = (choice: string, correct: string) => scoreAnswer({ round: 1, type: "binary", choice, correct, optionCount: 2, ...late });
    expect(one("AI", "AI")).toEqual({ points: 100, exact: true });
    expect(one("HUMAN", "AI")).toEqual({ points: -100, exact: false });
    expect(one("HUMAN", "HUMAN")).toEqual({ points: 100, exact: true });
  });

  it("random guessing averages 0 for every mix of AI and real images", () => {
    for (const n of [2, 4]) {
      for (let ai = 0; ai <= n; ai++) {
        // Every subset is equally likely when each image is a coin flip.
        let total = 0;
        for (let mask = 0; mask < 1 << n; mask++) {
          let caught = 0;
          let flagged = 0;
          for (let i = 0; i < n; i++) {
            if (!(mask & (1 << i))) continue;
            if (i < ai) caught++;
            else flagged++;
          }
          total += pickShare({ n, ai, caught, flagged });
        }
        expect(total / (1 << n), `n=${n} ai=${ai}`).toBeCloseTo(0, 10);
      }
    }
  });

  it("stays within -points..+points", () => {
    for (const correct of ["", "A", "AC", "ABD", "ABCD"]) {
      for (const choice of ["", "A", "B", "AC", "BD", "ABC", "ABCD"]) {
        const { points } = pick(correct, choice);
        expect(points).toBeGreaterThanOrEqual(-100);
        expect(points).toBeLessThanOrEqual(100);
      }
    }
  });

  it("shuffleSlots marks every AI image's slot, or none", () => {
    const imgs = [
      { id: "a", is_ai: true },
      { id: "b", is_ai: false },
      { id: "c", is_ai: true },
      { id: "d", is_ai: false },
    ];
    const keep = shuffleSlots(imgs, (max) => max - 1);
    const aiIds = new Set(["a", "c"]);
    expect(picksOf(keep.correctSlot).map((s) => keep.slots.find((x) => x.slot === s)!.imageId).every((id) => aiIds.has(id))).toBe(true);
    expect(keep.correctSlot).toHaveLength(2);
    expect(shuffleSlots(imgs.map((i) => ({ ...i, is_ai: false })), () => 0).correctSlot).toBe("");
  });
});
