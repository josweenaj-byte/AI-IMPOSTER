import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { closeDb, getDb } from "@/lib/db/client";
import { answer, question, questionImage } from "@/lib/db/schema";
import * as engine from "@/lib/game/engine";
import { leaderboardQuery, meQuery, publicStateQuery, runLive } from "@/lib/game/live";
import { pointsFor, normalizeSettings } from "@/lib/game/rules";
import type { PublicStateRow } from "@/lib/game/types";
import { HttpError } from "@/lib/http";

import {
  answersFor,
  cleanup,
  correctSlot,
  created,
  expireAutoNext,
  expireQuestion,
  gameRow,
  join,
  makeGame,
  markSeen,
  players,
  scanForLeaks,
  tinyImage,
  wrongSlot,
} from "./helpers";

afterAll(async () => {
  await cleanup();
  await closeDb();
});

async function expectHttp(p: Promise<unknown>, status: number, code: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof HttpError && e.status === status && e.code === code);
}

async function imageIdsOf(gameId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ id: questionImage.id })
    .from(questionImage)
    .innerJoin(question, eq(question.id, questionImage.question_id))
    .where(eq(question.game_id, gameId));
  return rows.map((r) => r.id);
}

describe("full game", () => {
  it("plays all 4 rounds with 3 players, scoring once per reveal", async () => {
    // A long auto-advance delay: this machine is ~240 ms from the database, so steps take seconds.
    const g = await makeGame({ 1: 2, 2: 1, 3: 1, 4: 2 }, { autoAdvanceDelaySec: 15 });
    const [a, b, c] = [await join(g.code, "Ana"), await join(g.code, "Ben"), await join(g.code, "Cy")];
    const secretImages = await imageIdsOf(g.id);

    // Round 1 (auto-run): Ana right, Ben wrong, Cy silent -> no fast advance; the timer decides.
    let s = await engine.startRound(g.id, 1);
    expect(s.phase).toBe("QUESTION");
    expect(s.auto_run).toBe(true);
    for (let q = 0; q < 2; q++) {
      for (const p of [a, b, c]) await engine.heartbeat(g.id, p.player.id); // Cy is present, just silent
      const pub = (await runLive(publicStateQuery(g.id)))[0];
      expect(pub.phase).toBe("QUESTION");
      expect(pub.active_options).toEqual([{ slot: "HUMAN" }, { slot: "AI" }]);
      expect(pub.reveal).toBeNull();
      expect(scanForLeaks(pub, secretImages)).toEqual([]);
      await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
      await engine.submitAnswer(g.id, b.player.id, await wrongSlot(g.id));
      expect((await runLive(publicStateQuery(g.id)))[0].answered_count).toBe(2);
      const me = (await runLive(meQuery(g.id, a.player.id)))[0];
      expect(me.answer_choice).toBeTruthy();
      expect(me.answer_is_correct).toBeNull();
      expect(me.answer_points).toBeNull();

      expect((await engine.tick(g.id)).advanced).toBe(false); // deadline not reached
      await expireQuestion(g.id);
      const t = await engine.tick(g.id);
      expect(t).toEqual({ advanced: true, phase: "REVEAL" });
      const revealed = (await runLive(publicStateQuery(g.id)))[0];
      expect(revealed.reveal?.correctSlot).toMatch(/^(AI|HUMAN)$/);
      expect(revealed.reveal?.voteCounts).toEqual({ AI: 1, HUMAN: 1 });
      expect(revealed.reveal?.explanation).toMatch(/^why 1\./);
      expect(revealed.auto_next_at).not.toBeNull();
      const meAfter = (await runLive(meQuery(g.id, a.player.id)))[0];
      expect(meAfter.answer_is_correct).toBe(true);
      expect(meAfter.answer_points).toBe(100);

      expect((await engine.tick(g.id)).advanced).toBe(false); // auto_next_at in the future
      await expireAutoNext(g.id);
      await engine.tick(g.id);
    }
    s = await gameRow(g.id);
    expect(s.phase).toBe("LEADERBOARD");
    expect(s.auto_run).toBe(false);
    expect(s.progress).toEqual({ totals: { "1": 2, "2": 1, "3": 1, "4": 2 }, completed: { "1": 2, "2": 0, "3": 0, "4": 0 } });
    let ps = await players(g.id);
    const byName = (n: string) => ps.find((p) => p.name === n)!;
    expect(byName("Ana")).toMatchObject({ score: 200, correct_count: 2, total_answered: 2, streak: 2 });
    // Wrong answers cost what right ones earn: two misses in round 1 (100 each).
    expect(byName("Ben")).toMatchObject({ score: -200, correct_count: 0, total_answered: 2, streak: 0 });
    expect(byName("Cy")).toMatchObject({ score: 0, total_answered: 0, streak: 0 });

    // Round 2: everyone answers -> fast advance reveals immediately. Heartbeats first: phones send
    // one every 10 s, and this test runs slower than that against a remote database.
    for (const p of [a, b, c]) await engine.heartbeat(g.id, p.player.id);
    await engine.startRound(g.id, 2);
    await engine.submitAnswer(g.id, a.player.id, await wrongSlot(g.id));
    await engine.submitAnswer(g.id, b.player.id, await correctSlot(g.id));
    const last = await engine.submitAnswer(g.id, c.player.id, await correctSlot(g.id));
    expect(last.revealed).toBe(true);
    s = await gameRow(g.id);
    expect(s.phase).toBe("REVEAL");
    expect(s.auto_finish_phase).toBe("LEADERBOARD");
    await expireAutoNext(g.id);
    await engine.tick(g.id);
    expect((await gameRow(g.id)).phase).toBe("LEADERBOARD");

    // Round 3 manual reveal by the host (everyone present, only Cy answers: no fast advance).
    for (const p of [a, b, c]) await engine.heartbeat(g.id, p.player.id);
    await engine.startRound(g.id, 3);
    await engine.submitAnswer(g.id, c.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    await expectHttp(engine.reveal(g.id), 409, "NOTHING_TO_REVEAL");
    await engine.skipQuestion(g.id); // from REVEAL: no more questions -> round finish
    expect((await gameRow(g.id)).phase).toBe("LEADERBOARD");

    ps = await players(g.id);
    // Round 2 (150): Ana wrong -150, Ben right +150. Round 3 (200): only Cy, right.
    expect(byName("Ana").score).toBe(50);
    expect(ps.find((p) => p.name === "Ben")!.score).toBe(-50);
    expect(ps.find((p) => p.name === "Cy")!.score).toBe(350);

    // Qualification (top 5 of 3 -> all); round 4 isn't current until the finale starts.
    s = await engine.qualify(g.id, 5);
    expect(s.phase).toBe("QUALIFICATION");
    expect(s.current_round).toBe(3);
    expect((await players(g.id)).every((p) => p.qualified)).toBe(true);

    // Round 4 with speed bonus (phones heartbeat every 10 s; this test is slower than that).
    for (const p of [a, b, c]) await engine.heartbeat(g.id, p.player.id);
    await engine.startRound(g.id, 4);
    expect((await runLive(publicStateQuery(g.id)))[0].eligible_count).toBe(3);
    for (let q = 0; q < 2; q++) {
      await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
      await expireQuestion(g.id);
      await engine.tick(g.id);
      await expireAutoNext(g.id);
      await engine.tick(g.id);
    }
    s = await gameRow(g.id);
    expect(s.phase).toBe("FINALE_PODIUM");
    expect(s.current_round).toBe(4);

    const r4 = (await answersFor(g.id)).filter((x) => x.player_id === a.player.id && x.points > 100 && x.is_correct);
    const settings = normalizeSettings({});
    for (const ans of r4.filter((x) => x.points >= 250)) {
      expect(ans.points).toBe(pointsFor({ round: 4, correct: true, responseMs: ans.response_ms, durationMs: 30_000, settings }));
      expect(ans.points).toBeGreaterThan(250); // answered well before the buzzer
    }
    // Scores equal the sum of awarded points (nothing applied twice).
    ps = await players(g.id);
    const all = await answersFor(g.id);
    for (const p of ps) {
      const sum = all.filter((x) => x.player_id === p.id).reduce((acc, x) => acc + x.points, 0);
      expect(p.score).toBe(sum);
    }
    const board = await runLive(leaderboardQuery(g.id));
    expect(board.map((r) => r.name)[0]).toBe("Ana");
  }, 400_000);
});

describe("tick", () => {
  it("10 concurrent ticks -> exactly one reveal, scores applied once", async () => {
    const g = await makeGame({ 1: 1 });
    const a = await join(g.code, "Tia");
    const b = await join(g.code, "Tom");
    await engine.startRound(g.id, 1);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.submitAnswer(g.id, b.player.id, await wrongSlot(g.id));
    await expireQuestion(g.id);
    const results = await Promise.all(Array.from({ length: 10 }, () => engine.tick(g.id)));
    expect(results.filter((r) => r.advanced)).toHaveLength(1);
    const ps = await players(g.id);
    expect(ps.find((p) => p.name === "Tia")).toMatchObject({ score: 100, correct_count: 1, total_answered: 1 });
    expect(ps.find((p) => p.name === "Tom")).toMatchObject({ score: -100, total_answered: 1 });
  });

  it("waits out the 750 ms answer grace before revealing", async () => {
    const g = await makeGame({ 1: 1 });
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    await expireQuestion(g.id, 200);
    expect((await engine.tick(g.id)).advanced).toBe(false);
    await expireQuestion(g.id, 1_000);
    expect(await engine.tick(g.id)).toEqual({ advanced: true, phase: "REVEAL" });
  });

  it("without auto-reveal or auto-run only expires the timer", async () => {
    const g = await makeGame({ 1: 1 }, { autoRevealOnTimeout: false });
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    await expireQuestion(g.id);
    expect(await engine.tick(g.id)).toEqual({ advanced: true, phase: "QUESTION" });
    const s = await gameRow(g.id);
    expect(s.timer_expired).toBe(true);
    expect((await engine.tick(g.id)).advanced).toBe(false);
    await engine.reveal(g.id);
    expect((await gameRow(g.id)).phase).toBe("REVEAL");
  });

  it("autoAdvanceDelaySec 0 is clamped to 1 s, so the reveal is shown", async () => {
    const g = await makeGame({ 1: 2 }, { autoAdvanceDelaySec: 0 });
    const first = (await engine.startRound(g.id, 1)).active_question_id;
    await expireQuestion(g.id);
    expect(await engine.tick(g.id)).toEqual({ advanced: true, phase: "REVEAL" });
    const s = await gameRow(g.id);
    expect(s.active_question_id).toBe(first);
    expect(s.auto_next_at).not.toBeNull();
    await expireAutoNext(g.id);
    expect(await engine.tick(g.id)).toEqual({ advanced: true, phase: "QUESTION" });
    expect((await gameRow(g.id)).completed_question_ids).toEqual([first]);
  });

  it("a due tick doesn't queue behind a held lock (SKIP LOCKED) and a not-due one never locks", async () => {
    const g = await makeGame({ 1: 1 });
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    /** Holds the game row lock (as an answer or admin action would) while `fn` runs. */
    const whileLocked = async <T>(fn: () => Promise<T>): Promise<T> => {
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let locked!: () => void;
      const lockTaken = new Promise<void>((r) => (locked = r));
      const holder = getDb().transaction(async (t) => {
        await t.execute(sql`SELECT id FROM game WHERE id = ${g.id} FOR UPDATE`);
        locked();
        await held;
      });
      await lockTaken;
      try {
        return await fn();
      } finally {
        release();
        await holder;
      }
    };
    // Not due: answered from the lockless read even though the row is locked.
    expect(await whileLocked(() => engine.tick(g.id))).toEqual({ advanced: false, phase: "QUESTION" });
    await expireQuestion(g.id);
    // Due but busy: skipped at once instead of queueing.
    expect(await whileLocked(() => engine.tick(g.id))).toEqual({ advanced: false, phase: "QUESTION" });
    expect(await engine.tick(g.id)).toEqual({ advanced: true, phase: "REVEAL" });
  });
});

async function getQuestionIds(gameId: string): Promise<string[]> {
  const rows = await getDb().select({ id: question.id }).from(question).where(eq(question.game_id, gameId)).orderBy(question.round, question.position);
  return rows.map((r) => r.id);
}

describe("answers", () => {
  it("accepts inside the grace window, rejects after it, keeps the first answer", async () => {
    const g = await makeGame({ 2: 1 });
    const a = await join(g.code, "Ari");
    const b = await join(g.code, "Bo");
    const c = await join(g.code, "Cal");
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    const right = await correctSlot(g.id);
    const wrong = await wrongSlot(g.id);

    // Duplicate while open: the first answer stands.
    const first = await engine.submitAnswer(g.id, a.player.id, wrong);
    expect(first.duplicate).toBe(false);
    expect(await engine.submitAnswer(g.id, a.player.id, right)).toMatchObject({ choice: wrong, duplicate: true });

    // Buzzer = now(); the answer's transaction starts a round trip or two later: after the buzzer,
    // inside the 750 ms grace (exact 750/751 boundaries are unit-tested in rules.test.ts). From this
    // machine a round trip is ~250 ms and a cold pooled connection can add more, so allow 3 tries.
    let graced: engine.SubmitResult | null = null;
    for (let attempt = 0; attempt < 3 && !graced; attempt++) {
      await expireQuestion(g.id, 0);
      try {
        graced = await engine.submitAnswer(g.id, b.player.id, right);
      } catch (err) {
        if (!(err instanceof HttpError && err.code === "ANSWER_CLOSED")) throw err;
      }
    }
    expect(graced?.duplicate).toBe(false);
    const late = await getDb().execute<{ late: boolean; ms: number }>(sql`
      SELECT a.answered_at > g.question_ends_at AS late,
             (extract(epoch from a.answered_at - g.question_ends_at) * 1000)::float8 AS ms
      FROM answer a JOIN game g ON g.id = a.game_id WHERE a.player_id = ${b.player.id}`);
    expect(late.rows[0].late).toBe(true); // by the DB clock, after the buzzer…
    expect(Number(late.rows[0].ms)).toBeLessThanOrEqual(750); // …and inside the grace

    await expireQuestion(g.id, 800); // past the grace
    await expectHttp(engine.submitAnswer(g.id, c.player.id, right), 409, "ANSWER_CLOSED");
    await expectHttp(engine.submitAnswer(g.id, c.player.id, "Z"), 409, "ANSWER_CLOSED");

    const rows = await getDb().select().from(answer).where(eq(answer.game_id, g.id));
    expect(rows.map((r) => r.choice).sort()).toEqual([wrong, right].sort());
  });

  it("rejects invalid choices and unknown players", async () => {
    const g = await makeGame({ 1: 1 });
    const a = await join(g.code, "Ida");
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    await expectHttp(engine.submitAnswer(g.id, a.player.id, "A"), 400, "INVALID_CHOICE");
    await expectHttp(engine.submitAnswer(g.id, crypto.randomUUID(), "AI"), 401, "PLAYER_UNKNOWN");
  });

  it("round 4: non-finalists can't answer", async () => {
    const g = await makeGame({ 4: 1 });
    const joined = [];
    for (const n of ["P1", "P2", "P3", "P4", "P5", "P6"]) joined.push(await join(g.code, n));
    await expectHttp(engine.startRound(g.id, 4), 409, "NO_FINALISTS");
    await expectHttp(engine.qualify(g.id, 4), 400, "INVALID_COUNT"); // always the top 5
    await engine.qualify(g.id, 5);
    const ps = await players(g.id);
    expect(ps.filter((p) => p.qualified)).toHaveLength(5);
    const out = ps.find((p) => !p.qualified)!;
    expect(out.name).toBe("P6"); // all tied at 0 -> join order decides
    await engine.startRound(g.id, 4);
    const pub = (await runLive(publicStateQuery(g.id)))[0];
    expect(pub.eligible_count).toBe(5);
    expect(pub.player_count).toBe(6);
    await expectHttp(engine.submitAnswer(g.id, out.id, "AI"), 403, "NOT_FINALIST");
    const ok = await engine.submitAnswer(g.id, joined[0].player.id, "AI");
    expect(ok.duplicate).toBe(false);
  });
});

describe("joining", () => {
  it("refuses a name on a new device; the token rejoins and keeps the profile", async () => {
    const g = await makeGame({ 1: 1 }, { fastAdvanceWhenAllAnswered: false });
    const first = await join(g.code, "Maya");
    await expectHttp(join(g.code, "  maya "), 409, "NAME_IN_USE");
    await markSeen([first.player.id], 60_000);
    await expectHttp(join(g.code, "MAYA"), 409, "NAME_TAKEN");

    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    await engine.submitAnswer(g.id, first.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    const again = await join(g.code, "Maya", first.token);
    expect(again.rejoined).toBe(true);
    expect(again.player.id).toBe(first.player.id);
    expect(again.player.score).toBe(100);
    // A token for another game is ignored -> treated as a new device.
    const other = await makeGame({});
    const stranger = await join(other.code, "Maya");
    await expectHttp(join(g.code, "Maya", stranger.token), 409, "NAME_IN_USE");
  });

  it("has no player cap: a game with 120 players still takes one more", async () => {
    const g = await makeGame({});
    await getDb().execute(sql`
      INSERT INTO player (game_id, name, name_key, avatar)
      SELECT ${g.id}, 'Bot ' || i, 'bot ' || i, 'sunny' FROM generate_series(1, 120) i`);
    const late = await join(g.code, "Latecomer");
    expect(late.player.name).toBe("Latecomer");
  });

  it("kicked players lose their token", async () => {
    const g = await makeGame({});
    const k = await join(g.code, "Kim");
    await engine.kickPlayer(g.id, k.player.id);
    await expectHttp(engine.heartbeat(g.id, k.player.id), 401, "PLAYER_UNKNOWN");
    const back = await join(g.code, "Kim", k.token); // token no longer matches a player: fresh join
    expect(back.rejoined).toBe(false);
    expect(back.player.id).not.toBe(k.player.id);
  });
});

describe("privacy", () => {
  it("public state never carries the answer before reveal (binary and pick)", async () => {
    const g = await makeGame({ 1: 1, 3: 1 }, { fastAdvanceWhenAllAnswered: false });
    const p = await join(g.code, "Spy");
    const secrets = await imageIdsOf(g.id);
    for (const qid of await getQuestionIds(g.id)) {
      await engine.startQuestion(g.id, qid);
      await engine.submitAnswer(g.id, p.player.id, await wrongSlot(g.id));
      const rows: PublicStateRow[] = await runLive(publicStateQuery(g.id));
      const me = await runLive(meQuery(g.id, p.player.id));
      const board = await runLive(leaderboardQuery(g.id));
      for (const payload of [rows, me, board]) expect(scanForLeaks(payload, secrets)).toEqual([]);
      expect(rows[0].reveal).toBeNull();
      expect(Object.keys(rows[0]).sort()).toEqual(
        [
          "active_options", "active_prompt", "active_question_id", "active_type", "answered_count", "auto_next_at", "auto_run",
          "code", "current_round", "eligible_count", "id", "name", "phase", "player_count", "progress", "public_settings",
          "question_duration_sec", "question_ends_at", "question_started_at", "rehearsal", "reveal", "timer_expired", "version",
        ].sort(),
      );
      expect(me[0].answer_is_correct).toBeNull();
      await engine.reveal(g.id);
      expect((await runLive(publicStateQuery(g.id)))[0].reveal?.correctSlot).toBe(await correctSlot(g.id));
    }
  });
});

describe("rules kept from the old server, holes fixed", () => {
  it("re-running a played round reverts its points instead of double counting", async () => {
    const g = await makeGame({ 1: 1 }, { fastAdvanceWhenAllAnswered: false });
    const a = await join(g.code, "Rae");
    await engine.startRound(g.id, 1);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    expect((await players(g.id))[0].score).toBe(100);
    await engine.startRound(g.id, 1); // replay
    expect((await players(g.id))[0]).toMatchObject({ score: 0, correct_count: 0, total_answered: 0 });
    expect(await answersFor(g.id)).toHaveLength(0);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    expect((await players(g.id))[0].score).toBe(100);
  });

  it("finaleResetScores keeps finale points out of the overall score", async () => {
    const g = await makeGame({ 4: 1 }, { finaleResetScores: true, fastAdvanceWhenAllAnswered: false });
    const a = await join(g.code, "Fin");
    await engine.qualify(g.id);
    await engine.startRound(g.id, 4);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    const [p] = await players(g.id);
    expect(p.score).toBe(0);
    expect(p.finale_score).toBeGreaterThan(250);
  });

  it("skip reveals (scoring once) and starts the next question", async () => {
    const g = await makeGame({ 1: 2 });
    const a = await join(g.code, "Sky");
    const first = (await engine.startRound(g.id, 1)).active_question_id;
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    const s = await engine.skipQuestion(g.id);
    expect(s.phase).toBe("QUESTION");
    expect(s.active_question_id).not.toBe(first);
    expect(s.auto_run).toBe(true);
    expect((await players(g.id))[0].score).toBe(100);
    await engine.skipQuestion(g.id);
    expect((await gameRow(g.id)).phase).toBe("LEADERBOARD");
  });

  it("slots are reshuffled with the AI image behind the correct slot", async () => {
    const g = await makeGame({ 3: 1 });
    const qid = (await getQuestionIds(g.id))[0];
    const ai = (await getDb().select().from(questionImage).where(eq(questionImage.question_id, qid))).find((i) => i.is_ai)!;
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const s = await engine.startQuestion(g.id, qid);
      expect(s.active_options.map((o) => o.slot)).toEqual(["A", "B", "C", "D"]);
      const slot = s.active_slot_images.find((x) => x.imageId === ai.id)!.slot;
      expect(slot).toBe(s.active_correct_slot);
      seen.add(slot);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("validates question uploads", async () => {
    const g = await makeGame({});
    const img = await (await import("./helpers")).tinyImage();
    await expectHttp(engine.createQuestion(g.id, { round: 2, aiIndex: 0 }, [img]), 400, "WRONG_IMAGE_COUNT");
    await expectHttp(engine.createQuestion(g.id, { round: 2, aiIndex: 2 }, [img, img]), 400, "AI_IMAGES_REQUIRED");
    await expectHttp(engine.createQuestion(g.id, { round: 1 }, [img]), 400, "CORRECT_ANSWER_REQUIRED");
    await expectHttp(engine.createQuestion(g.id, { round: 1, correctAnswer: "AI" }, [Buffer.from("not an image")]), 400, "NOT_AN_IMAGE");
  });

  it("copies questions with their images", async () => {
    const src = await makeGame({ 1: 1, 2: 1 });
    const dst = await makeGame({ 1: 1 });
    expect(await engine.copyQuestions(dst.id, src.id)).toEqual({ copied: 2 });
    const d = await gameRow(dst.id);
    expect(d.progress.totals).toMatchObject({ "1": 2, "2": 1 });
    expect((await imageIdsOf(dst.id)).length).toBe(1 + 1 + 2);
  });
});

describe("counters on the game row", () => {
  const pub = async (id: string) => (await runLive(publicStateQuery(id)))[0];

  it("public state reads only the game row and its counters follow joins, answers, kicks and resets", async () => {
    const g = await makeGame({ 1: 2 }, { fastAdvanceWhenAllAnswered: false });
    expect(publicStateQuery(g.id).sql).not.toMatch(/\b(answer|player|JOIN)\b/i);
    const [a, b] = [await join(g.code, "Cnt A"), await join(g.code, "Cnt B")];
    const v0 = (await pub(g.id)).version;
    expect(await pub(g.id)).toMatchObject({ player_count: 2, answered_count: 0 });

    const first = (await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0])).active_question_id!;
    expect(await pub(g.id)).toMatchObject({ player_count: 2, answered_count: 0, eligible_count: 2 });
    await engine.submitAnswer(g.id, a.player.id, "AI");
    await engine.submitAnswer(g.id, a.player.id, "HUMAN"); // duplicate: not counted twice
    const mid = await pub(g.id);
    expect(mid).toMatchObject({ answered_count: 1, eligible_count: 2 });
    expect(mid.version).toBeGreaterThan(v0);

    // Joining mid-question (rounds 1-3): the question waits for the newcomer too.
    const c = await join(g.code, "Cnt C");
    expect(await pub(g.id)).toMatchObject({ player_count: 3, answered_count: 1, eligible_count: 3 });

    // Kicking someone who answered takes their answer out of the count.
    await engine.kickPlayer(g.id, a.player.id);
    expect(await pub(g.id)).toMatchObject({ player_count: 2, answered_count: 0, eligible_count: 2 });

    // Re-running the question clears its answers; lobby zeroes the question counters.
    await engine.submitAnswer(g.id, b.player.id, "AI");
    await engine.startQuestion(g.id, first);
    expect(await pub(g.id)).toMatchObject({ answered_count: 0, eligible_count: 2 });
    await engine.returnToLobby(g.id);
    expect(await pub(g.id)).toMatchObject({ answered_count: 0, eligible_count: 0, player_count: 2 });

    await engine.resetGame(g.id, { keepPlayers: true });
    expect((await pub(g.id)).player_count).toBe(2);
    await engine.resetGame(g.id);
    expect((await pub(g.id)).player_count).toBe(0);
    expect(c.player.id).toBeTruthy();
  });

  it("waits only for players online when the question started, plus anyone who comes back or answers", async () => {
    const g = await makeGame({ 1: 1 });
    const [on, woke, late] = [await join(g.code, "Online"), await join(g.code, "Woke"), await join(g.code, "Late")];
    await markSeen([woke.player.id, late.player.id], 60_000);
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    expect(await pub(g.id)).toMatchObject({ eligible_count: 1, answered_count: 0 });
    // A phone waking up heartbeats: the question waits for it now (and only once).
    await engine.heartbeat(g.id, woke.player.id);
    await engine.heartbeat(g.id, woke.player.id);
    expect(await pub(g.id)).toMatchObject({ eligible_count: 2, answered_count: 0 });
    // An absent player who answers is counted on both sides, so no early reveal.
    expect((await engine.submitAnswer(g.id, late.player.id, "AI")).revealed).toBe(false);
    expect(await pub(g.id)).toMatchObject({ eligible_count: 3, answered_count: 1, phase: "QUESTION" });
    expect((await engine.submitAnswer(g.id, woke.player.id, "AI")).revealed).toBe(false);
    // The last awaited answer reveals, in manual mode too.
    const last = await engine.submitAnswer(g.id, on.player.id, "HUMAN");
    expect(last.revealed).toBe(true);
    expect(await pub(g.id)).toMatchObject({ phase: "REVEAL", auto_next_at: null, answered_count: 3 });
    // After the question closed, heartbeats no longer touch the set.
    await engine.heartbeat(g.id, woke.player.id);
    expect((await pub(g.id)).eligible_count).toBe(3);
  });

  it("kicking the last player who hasn't answered reveals (fast advance re-checks)", async () => {
    const g = await makeGame({ 1: 1 });
    const [a, b] = [await join(g.code, "Kick A"), await join(g.code, "Kick B")];
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    expect((await engine.submitAnswer(g.id, a.player.id, "AI")).revealed).toBe(false);
    await engine.kickPlayer(g.id, b.player.id);
    expect(await pub(g.id)).toMatchObject({ phase: "REVEAL", answered_count: 1, eligible_count: 1 });
  });

  it("30 players answering at once: every answer counted once, one reveal, no deadlock", async () => {
    const g = await makeGame({ 2: 1 });
    await getDb().execute(sql`
      WITH ins AS (
        INSERT INTO player (game_id, name, name_key, avatar)
        SELECT ${g.id}, 'Bot ' || i, 'bot ' || i, 'sunny' FROM generate_series(1, 30) i RETURNING id
      )
      INSERT INTO player_presence (player_id, game_id, last_seen_at) SELECT id, ${g.id}, now() FROM ins`);
    const ids = (await players(g.id)).map((p) => p.id);
    await engine.startQuestion(g.id, (await getQuestionIds(g.id))[0]);
    expect((await pub(g.id)).eligible_count).toBe(30);
    const results = await Promise.all(ids.map((id, i) => engine.submitAnswer(g.id, id, i % 2 ? "A" : "B")));
    expect(results.every((r) => !r.duplicate)).toBe(true);
    expect(results.filter((r) => r.revealed)).toHaveLength(1);
    expect(await answersFor(g.id)).toHaveLength(30);
    const after = await pub(g.id);
    expect(after).toMatchObject({ phase: "REVEAL", answered_count: 30, eligible_count: 30 });
    expect(Object.values(after.reveal!.voteCounts).reduce((x, y) => x + y, 0)).toBe(30);
  });

  it("finalists are locked once a finale question was revealed; a replay undoes exactly the stored points", async () => {
    const g = await makeGame({ 1: 1, 4: 1 }, { finaleResetScores: true, fastAdvanceWhenAllAnswered: false });
    const a = await join(g.code, "Fae");
    await engine.startRound(g.id, 1);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    await engine.qualify(g.id, 5);
    await engine.qualify(g.id, 5); // before the finale: fine
    await engine.heartbeat(g.id, a.player.id);
    await engine.startRound(g.id, 4);
    await engine.submitAnswer(g.id, a.player.id, await correctSlot(g.id));
    await engine.reveal(g.id);
    const [played] = await players(g.id);
    expect(played.score).toBe(100);
    expect(played.finale_score).toBeGreaterThan(250);
    await expectHttp(engine.qualify(g.id, 5), 409, "FINALE_PLAYED");
    expect((await players(g.id))[0].finale_score).toBe(played.finale_score);

    // Replaying the finale takes exactly its stored points back off finale_score; score (which
    // never got them with finaleResetScores) keeps round 1's 100.
    await engine.startRound(g.id, 4);
    const [replayed] = await players(g.id);
    expect(replayed).toMatchObject({ finale_score: 0, score: 100, correct_count: 1, total_answered: 1 });
  });
});

describe("stale admin actions", () => {
  it("acts only when the host saw the current phase and question", async () => {
    const g = await makeGame({ 1: 2 });
    const [q1, q2] = await getQuestionIds(g.id);
    await engine.startQuestion(g.id, q1, { expect: { phase: "LOBBY", questionId: null } });
    // The host's screen still shows the lobby: a second click must not start q2 over q1.
    await expectHttp(engine.startQuestion(g.id, q2, { expect: { phase: "LOBBY", questionId: null } }), 409, "STALE_STATE");
    await expectHttp(engine.reveal(g.id, { expect: { phase: "QUESTION", questionId: q2 } }), 409, "STALE_STATE");
    expect((await gameRow(g.id)).active_question_id).toBe(q1);
    await engine.reveal(g.id, { expect: { phase: "QUESTION", questionId: q1 } });
    await expectHttp(engine.skipQuestion(g.id, { expect: { phase: "QUESTION", questionId: q1 } }), 409, "STALE_STATE");
    expect((await gameRow(g.id)).phase).toBe("REVEAL");
    // Without `expect` actions still work (backwards compatible).
    await engine.returnToLobby(g.id);
    expect((await gameRow(g.id)).phase).toBe("LOBBY");
  });
});

describe("several AI pictures and fair minus points", () => {

  it("a round 3 question with two AI pictures scores each picture as an equal share", async () => {
    const g = await engine.createGame({ name: `itest multi ${Date.now()}`, rehearsal: true });
    created.add(g.id);
    await engine.updateSettings(g.id, { fastAdvanceWhenAllAnswered: false });
    const files = await Promise.all(Array.from({ length: 4 }, () => tinyImage()));
    await engine.createQuestion(g.id, { round: 3, aiIndexes: [0, 2] }, files);
    const exact = await join(g.code, "Exact");
    const half = await join(g.code, "Half");
    const off = await join(g.code, "Off");
    const none = await join(g.code, "None");
    await engine.startRound(g.id, 3);
    const key = (await gameRow(g.id)).active_correct_slot!;
    expect(key).toHaveLength(2);
    const real = ["A", "B", "C", "D"].filter((s) => !key.includes(s));
    await engine.submitAnswer(g.id, exact.player.id, key);
    await engine.submitAnswer(g.id, half.player.id, key[0]);
    await engine.submitAnswer(g.id, off.player.id, real.join(""));
    await engine.submitAnswer(g.id, none.player.id, "");
    await expectHttp(engine.submitAnswer(g.id, none.player.id, "AE"), 400, "INVALID_CHOICE");
    const revealed = await engine.reveal(g.id);
    expect(revealed.reveal?.correctSlot).toBe(key);
    expect(revealed.reveal?.answers).toBe(4);
    const ps = await players(g.id);
    const score = (n: string) => ps.find((p) => p.name === n)!.score;
    expect(score("Exact")).toBe(200);
    expect(score("Half")).toBe(100);
    expect(score("Off")).toBe(-200);
    expect(score("None")).toBe(0);
    expect(ps.find((p) => p.name === "Exact")!.correct_count).toBe(1);
    expect(ps.find((p) => p.name === "Half")!.correct_count).toBe(0);
  });

  it("a question may have no AI picture at all", async () => {
    const g = await engine.createGame({ name: `itest none ${Date.now()}`, rehearsal: true });
    created.add(g.id);
    const files = await Promise.all(Array.from({ length: 2 }, () => tinyImage()));
    await engine.createQuestion(g.id, { round: 2, aiIndexes: [] }, files);
    await engine.startRound(g.id, 2);
    expect((await gameRow(g.id)).active_correct_slot).toBe("");
  });
});
