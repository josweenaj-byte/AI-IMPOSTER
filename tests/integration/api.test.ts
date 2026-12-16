/**
 * Route handlers called directly as functions with real Request objects, against the Neon test
 * branch. `next/headers` cookies() is backed by an in-memory jar (there is no Next request scope
 * here); everything else is the production code path.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

import * as adminGame from "@/app/api/admin/games/[id]/route";
import * as adminActions from "@/app/api/admin/games/[id]/actions/route";
import * as adminCopy from "@/app/api/admin/games/[id]/copy-questions/route";
import * as adminLive from "@/app/api/admin/games/[id]/live/route";
import * as adminQuestion from "@/app/api/admin/games/[id]/questions/[qid]/route";
import * as adminQuestions from "@/app/api/admin/games/[id]/questions/route";
import * as adminState from "@/app/api/admin/games/[id]/state/route";
import * as adminGames from "@/app/api/admin/games/route";
import * as adminImages from "@/app/api/admin/images/[imageId]/route";
import * as login from "@/app/api/admin/login/route";
import * as logout from "@/app/api/admin/logout/route";
import * as answerRoute from "@/app/api/games/[code]/answer/route";
import * as heartbeatRoute from "@/app/api/games/[code]/heartbeat/route";
import * as imgRoute from "@/app/api/games/[code]/img/[questionId]/[slot]/route";
import * as joinRoute from "@/app/api/games/[code]/join/route";
import * as liveRoute from "@/app/api/games/[code]/live/route";
import * as stateRoute from "@/app/api/games/[code]/state/route";
import * as tickRoute from "@/app/api/games/[code]/tick/route";
import * as health from "@/app/api/health/route";
import * as time from "@/app/api/time/route";
import { sql } from "drizzle-orm";

import { ADMIN_COOKIE, signAdminToken } from "@/lib/auth/admin";
import { signPlayerToken } from "@/lib/auth/player";
import { closeDb, getDb } from "@/lib/db/client";
import { resetRateLimit } from "@/lib/rate-limit";
import { proxy } from "@/proxy";

import { cleanup, correctSlot, created, expireQuestion, gameRow, scanForLeaks, tinyImage } from "./helpers";

const BASE = "http://localhost:3000";
const runIp = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const ips = new Set<string>();

function req(path: string, init: { method?: string; body?: unknown; token?: string; ip?: string; form?: FormData } = {}) {
  const headers = new Headers({ "x-forwarded-for": init.ip ?? runIp });
  if (init.token) headers.set("authorization", `Bearer ${init.token}`);
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.body);
  }
  ips.add(init.ip ?? runIp);
  return new Request(BASE + path, { method: init.method ?? (body ? "POST" : "GET"), headers, body });
}
const p = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });
const body = async (res: Response) => res.json();

async function signIn() {
  jar.set(ADMIN_COOKIE, await signAdminToken("admin"));
}

beforeEach(() => jar.clear());

afterAll(async () => {
  for (const ip of ips) {
    for (const name of ["admin", "nobody"]) await resetRateLimit(`login:${ip}:${name}`);
    await resetRateLimit(`join:${ip}`);
    await resetRateLimit(`tick:${ip}`);
  }
  await cleanup();
  await closeDb();
});

describe("admin auth", () => {
  it("every /api/admin route answers 401 without the session cookie", async () => {
    const id = crypto.randomUUID();
    const calls: [string, Promise<Response>][] = [
      ["GET games", adminGames.GET()],
      ["POST games", adminGames.POST(req("/api/admin/games", { body: { name: "x" } }))],
      ["GET game", adminGame.GET(req(`/api/admin/games/${id}`), p({ id }))],
      ["PATCH game", adminGame.PATCH(req(`/api/admin/games/${id}`, { method: "PATCH", body: {} }), p({ id }))],
      ["DELETE game", adminGame.DELETE(req(`/api/admin/games/${id}`, { method: "DELETE" }), p({ id }))],
      ["POST actions", adminActions.POST(req(`/api/admin/games/${id}/actions`, { body: { action: "reveal" } }), p({ id }))],
      ["GET questions", adminQuestions.GET(req(`/api/admin/games/${id}/questions`), p({ id }))],
      ["POST questions", adminQuestions.POST(req(`/api/admin/games/${id}/questions`, { form: new FormData() }), p({ id }))],
      ["PATCH questions", adminQuestions.PATCH(req(`/api/admin/games/${id}/questions`, { method: "PATCH", body: {} }), p({ id }))],
      ["DELETE question", adminQuestion.DELETE(req(`/api/admin/games/${id}/questions/${id}`, { method: "DELETE" }), p({ id, qid: id }))],
      ["POST copy", adminCopy.POST(req(`/api/admin/games/${id}/copy-questions`, { body: { fromGameId: id } }), p({ id }))],
      ["POST live", adminLive.POST(req(`/api/admin/games/${id}/live`, { body: { kind: "game" } }), p({ id }))],
      ["GET state", adminState.GET(req(`/api/admin/games/${id}/state`), p({ id }))],
      ["GET image", adminImages.GET(req(`/api/admin/images/${id}`), p({ imageId: id }))],
    ];
    for (const [name, call] of calls) {
      const res = await call;
      expect(res.status, name).toBe(401);
      expect((await body(res)).error.code, name).toBe("UNAUTHENTICATED");
    }
    // A forged cookie (wrong secret) is still signed out.
    jar.set(ADMIN_COOKIE, "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYWRtaW4iLCJzdWIiOiJhZG1pbiJ9.bad");
    expect((await adminGames.GET()).status).toBe(401);
  });

  it("logs in, rejects bad passwords, and rate-limits to 10 attempts per 10 minutes per IP + username", async () => {
    const ip = `192.0.2.${Math.floor(Math.random() * 250)}`;
    ips.add(ip);
    await resetRateLimit(`login:${ip}:admin`);
    await resetRateLimit(`login:${ip}:nobody`);
    const bad = await login.POST(req("/api/admin/login", { body: { username: "admin", password: "11215" }, ip }));
    expect(bad.status).toBe(401);
    expect(jar.has(ADMIN_COOKIE)).toBe(false);

    const ok = await login.POST(req("/api/admin/login", { body: { username: "admin", password: "11216" }, ip }));
    expect(ok.status).toBe(200);
    expect(jar.has(ADMIN_COOKIE)).toBe(true);
    expect((await adminGames.GET()).status).toBe(200);
    await logout.POST();
    expect(jar.has(ADMIN_COOKIE)).toBe(false);

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await login.POST(req("/api/admin/login", { body: { username: "admin", password: "nope" }, ip }))).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    // Even the right password is refused while limited (also spelled differently).
    expect((await login.POST(req("/api/admin/login", { body: { username: "admin", password: "11216" }, ip }))).status).toBe(429);
    expect((await login.POST(req("/api/admin/login", { body: { username: " ADMIN ", password: "11216" }, ip }))).status).toBe(429);
    const locked = await login.POST(req("/api/admin/login", { body: { username: "admin", password: "11216" }, ip }));
    expect((await body(locked)).error).toEqual({ code: "TOO_MANY_ATTEMPTS", message: "Too many attempts. Try again in 10 minutes." });
    // Someone guessing other names on the same venue IP doesn't share the admin's counter.
    expect((await login.POST(req("/api/admin/login", { body: { username: "nobody", password: "x" }, ip }))).status).toBe(401);
  });

  it("proxy redirects signed-out /admin pages to /admin/login, but not the login page", async () => {
    const out = await proxy(new NextRequest(`${BASE}/admin/games/abc`));
    expect(out.status).toBe(307);
    expect(new URL(out.headers.get("location")!).pathname).toBe("/admin/login");
    const loginPage = await proxy(new NextRequest(`${BASE}/admin/login`));
    expect(loginPage.headers.get("location")).toBeNull();
    const signedIn = await proxy(
      new NextRequest(`${BASE}/admin`, { headers: { cookie: `${ADMIN_COOKIE}=${await signAdminToken("admin")}` } }),
    );
    expect(signedIn.headers.get("location")).toBeNull();
  });
});

describe("game over HTTP", () => {
  it("create → upload → join → answer → reveal, with no answer leak before the reveal", async () => {
    await signIn();
    const createdRes = await adminGames.POST(req("/api/admin/games", { body: { name: "api test", rehearsal: true } }));
    expect(createdRes.status).toBe(201);
    const { game } = await body(createdRes);
    created.add(game.id);
    expect(game.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    const id = game.id as string;
    const code = game.code as string;
    // One player below: keep the question open after their answer (fast advance would reveal it).
    await adminGame.PATCH(req(`/api/admin/games/${id}`, { method: "PATCH", body: { settings: { fastAdvanceWhenAllAnswered: false } } }), p({ id }));

    // Upload validation.
    const formFor = async (fields: Record<string, string>, n: number, extra?: Blob) => {
      const f = new FormData();
      for (const [k, v] of Object.entries(fields)) f.set(k, v);
      for (let i = 0; i < n; i++) f.append("images", new Blob([new Uint8Array(await tinyImage())], { type: "image/png" }), `x${i}.png`);
      if (extra) f.append("images", extra, "extra.bin");
      return f;
    };
    const post = async (form: FormData) => adminQuestions.POST(req(`/api/admin/games/${id}/questions`, { form }), p({ id }));
    expect((await post(await formFor({ round: "3", aiIndex: "0" }, 3))).status).toBe(400);
    expect((await post(await formFor({ round: "1" }, 1))).status).toBe(400);
    expect((await post(await formFor({ round: "1", correctAnswer: "AI" }, 0, new Blob(["hello"])))).status).toBe(400);
    const r3 = await post(await formFor({ round: "3", aiIndex: "2", prompt: "Which one?", explanation: "Look at the hands." }, 4));
    expect(r3.status).toBe(201);
    const r1 = await post(await formFor({ round: "1", correctAnswer: "HUMAN" }, 1));
    expect(r1.status).toBe(201);

    const qs = await body(await adminQuestions.GET(req(`/api/admin/games/${id}/questions`), p({ id })));
    expect(qs.questions).toHaveLength(2);
    const r3q = qs.questions.find((q: { round: number }) => q.round === 3);
    expect(r3q.images.filter((i: { is_ai: boolean }) => i.is_ai)).toHaveLength(1);
    const imageIds: string[] = qs.questions.flatMap((q: { images: { id: string }[] }) => q.images.map((i) => i.id));

    const thumb = await adminImages.GET(req(`/api/admin/images/${imageIds[0]}`), p({ imageId: imageIds[0] }));
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get("content-type")).toBe("image/webp");

    // Players join (cookie jar cleared: players have no admin session).
    jar.clear();
    const joinRes = await joinRoute.POST(req(`/api/games/${code.toLowerCase()}/join`, { body: { name: "Zed", avatar: "sunny" } }), p({ code: code.toLowerCase() }));
    expect(joinRes.status).toBe(200);
    const zed = await body(joinRes);
    expect(zed.player.name).toBe("Zed");
    const dup = await joinRoute.POST(req(`/api/games/${code}/join`, { body: { name: "zed", avatar: "sunny" } }), p({ code }));
    expect(dup.status).toBe(409);
    expect((await body(dup)).error.code).toBe("NAME_IN_USE");
    const rejoin = await joinRoute.POST(req(`/api/games/${code}/join`, { body: {}, token: zed.token }), p({ code }));
    expect((await body(rejoin)).player.id).toBe(zed.player.id);
    const bad = await joinRoute.POST(req(`/api/games/NOPE99/join`, { body: { name: "x", avatar: "a" } }), p({ code: "NOPE99" }));
    expect(bad.status).toBe(404);

    expect((await heartbeatRoute.POST(req(`/api/games/${code}/heartbeat`, { method: "POST", token: zed.token }), p({ code }))).status).toBe(200);
    expect((await heartbeatRoute.POST(req(`/api/games/${code}/heartbeat`, { method: "POST" }), p({ code }))).status).toBe(401);

    // Host starts round 3 in manual mode.
    await signIn();
    const qid = r3q.id as string;
    const start = await adminActions.POST(
      req(`/api/admin/games/${id}/actions`, { body: { action: "start_question", questionId: qid, expect: { phase: "LOBBY", questionId: null } } }),
      p({ id }),
    );
    expect(start.status).toBe(200);
    // A second click from a console that still shows the lobby is refused, and changes nothing.
    const stale = await adminActions.POST(
      req(`/api/admin/games/${id}/actions`, { body: { action: "reveal", expect: { phase: "LOBBY", questionId: null } } }),
      p({ id }),
    );
    expect(stale.status).toBe(409);
    expect((await body(stale)).error).toEqual({ code: "STALE_STATE", message: "The game moved on. Check the screen and try again." });
    expect((await gameRow(id)).phase).toBe("QUESTION");
    const badExpect = await adminActions.POST(
      req(`/api/admin/games/${id}/actions`, { body: { action: "reveal", expect: { phase: "NOPE", questionId: qid } } }),
      p({ id }),
    );
    expect(badExpect.status).toBe(400);
    jar.clear();

    // Payload scan: /state, live seals, and the image route while the question runs.
    const stateRes = await stateRoute.GET(req(`/api/games/${code}/state`, { token: zed.token }), p({ code }));
    expect(stateRes.headers.get("cache-control")).toBe("private, no-store");
    const state = await body(stateRes);
    expect(state.public.phase).toBe("QUESTION");
    expect(state.public.reveal).toBeNull();
    expect(state.me.id).toBe(zed.player.id);
    expect(scanForLeaks(state, imageIds)).toEqual([]);

    for (const kind of ["public", "leaderboard", "me"]) {
      const res = await liveRoute.POST(req(`/api/games/${code}/live`, { body: { kind }, token: zed.token }), p({ code }));
      expect(res.status, kind).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      const sealed = await body(res);
      expect(typeof sealed.capability).toBe("string");
      expect(sealed.expiresAt).toBeGreaterThan(Date.now());
      expect(scanForLeaks(sealed, imageIds)).toEqual([]);
    }
    expect((await liveRoute.POST(req(`/api/games/${code}/live`, { body: { kind: "me" } }), p({ code }))).status).toBe(401);
    expect((await liveRoute.POST(req(`/api/games/${code}/live`, { body: { kind: "votes" } }), p({ code }))).status).toBe(400);

    const imgOk = await imgRoute.GET(req(`/api/games/${code}/img/${qid}/B`), p({ code, questionId: qid, slot: "B" }));
    expect(imgOk.status).toBe(200);
    expect(imgOk.headers.get("cache-control")).toBe("private, max-age=60, no-transform");
    expect(imgOk.headers.get("content-type")).toBe("image/webp");
    const otherQ = qs.questions.find((q: { round: number }) => q.round === 1).id;
    expect((await imgRoute.GET(req(`/api/games/${code}/img/${otherQ}/A`), p({ code, questionId: otherQ, slot: "A" }))).status).toBe(404);
    expect((await imgRoute.GET(req(`/api/games/${code}/img/${qid}/E`), p({ code, questionId: qid, slot: "E" }))).status).toBe(404);

    // Answers: forged token, wrong game token, valid answer, duplicate.
    const forged = (await signPlayerToken({ gameId: crypto.randomUUID(), playerId: zed.player.id })) as string;
    expect((await answerRoute.POST(req(`/api/games/${code}/answer`, { body: { choice: "A" }, token: forged }), p({ code }))).status).toBe(401);
    expect((await answerRoute.POST(req(`/api/games/${code}/answer`, { body: { choice: "A" }, token: zed.token + "x" }), p({ code }))).status).toBe(401);
    const right = await correctSlot(id);
    const pick = right === "A" ? "B" : "A";
    const ans = await answerRoute.POST(req(`/api/games/${code}/answer`, { body: { choice: pick }, token: zed.token }), p({ code }));
    expect(ans.status).toBe(200);
    expect((await body(ans)).answer.duplicate).toBe(false);
    const again = await body(await answerRoute.POST(req(`/api/games/${code}/answer`, { body: { choice: right }, token: zed.token }), p({ code })));
    expect(again.answer).toMatchObject({ choice: pick, duplicate: true });

    const midState = await body(await stateRoute.GET(req(`/api/games/${code}/state`, { token: zed.token }), p({ code })));
    expect(midState.me.answer_choice).toBe(pick);
    expect(midState.me.answer_is_correct).toBeNull();
    expect(midState.public.answered_count).toBe(1);
    expect(scanForLeaks(midState, imageIds)).toEqual([]);

    // Admin sees the votes and the correct slot.
    await signIn();
    const adminView = await body(await adminState.GET(req(`/api/admin/games/${id}/state`), p({ id })));
    expect(adminView.game.active_correct_slot).toBe(right);
    expect(adminView.votes).toEqual([{ choice: pick, votes: 1 }]);
    const sealedAdmin = await adminLive.POST(req(`/api/admin/games/${id}/live`, { body: { kind: "votes" } }), p({ id }));
    expect(sealedAdmin.status).toBe(200);
    jar.clear();

    // Timer: early tick does nothing; after the deadline + grace it reveals.
    expect(await body(await tickRoute.POST(req(`/api/games/${code}/tick`, { method: "POST" }), p({ code })))).toMatchObject({ advanced: false });
    await expireQuestion(id);
    const lateAns = await answerRoute.POST(req(`/api/games/${code}/answer`, { body: { choice: right }, token: zed.token }), p({ code }));
    expect(lateAns.status).toBe(409);
    expect(await body(await tickRoute.POST(req(`/api/games/${code}/tick`, { method: "POST" }), p({ code })))).toEqual({ advanced: true, phase: "REVEAL" });

    const after = await body(await stateRoute.GET(req(`/api/games/${code}/state`, { token: zed.token }), p({ code })));
    expect(after.public.reveal.correctSlot).toBe(right);
    expect(after.public.reveal.explanation).toBe("Look at the hands.");
    expect(after.me.answer_is_correct).toBe(false);
    // Round 3 (200 points, 4 pictures, 1 AI): one real picture wrongly flagged costs 200 / 3.
    expect(after.me.answer_points).toBe(-67);
    // Still servable during REVEAL, gone after returning to the lobby.
    expect((await imgRoute.GET(req(`/api/games/${code}/img/${qid}/A`), p({ code, questionId: qid, slot: "A" }))).status).toBe(200);
    await signIn();
    await adminActions.POST(req(`/api/admin/games/${id}/actions`, { body: { action: "lobby" } }), p({ id }));
    expect((await imgRoute.GET(req(`/api/games/${code}/img/${qid}/A`), p({ code, questionId: qid, slot: "A" }))).status).toBe(404);

    // Settings + kick + delete question.
    const patched = await adminGame.PATCH(
      req(`/api/admin/games/${id}`, { method: "PATCH", body: { name: "renamed", settings: { roundTimers: { "1": 500 }, finalistCount: 5 } } }),
      p({ id }),
    );
    const patchedBody = await body(patched);
    expect(patchedBody.game.name).toBe("renamed");
    expect(patchedBody.settings.roundTimers["1"]).toBe(120);
    expect(patchedBody.settings.finalistCount).toBe(5);
    const badAction = await adminActions.POST(req(`/api/admin/games/${id}/actions`, { body: { action: "explode" } }), p({ id }));
    expect(badAction.status).toBe(400);
    const kick = await adminActions.POST(req(`/api/admin/games/${id}/actions`, { body: { action: "kick", playerId: zed.player.id } }), p({ id }));
    expect(kick.status).toBe(200);
    jar.clear();
    const goneState = await body(await stateRoute.GET(req(`/api/games/${code}/state`, { token: zed.token }), p({ code })));
    expect(goneState.me).toBeNull();
    await signIn();
    const del = await adminQuestion.DELETE(req(`/api/admin/games/${id}/questions/${otherQ}`, { method: "DELETE" }), p({ id, qid: otherQ }));
    expect(del.status).toBe(200);
    expect((await gameRow(id)).progress.totals["1"]).toBe(0);
  });

  it("utility routes", async () => {
    const t = await body(await time.GET());
    expect(Math.abs(t.now - Date.now())).toBeLessThan(5_000);
    const h = await health.GET();
    expect(h.status).toBe(200);
    expect(await body(h)).toEqual({ ok: true, db: "ok" });
    expect((await stateRoute.GET(req(`/api/games/ZZZZZZ/state`), p({ code: "ZZZZZZ" }))).status).toBe(404);
    expect((await stateRoute.GET(req(`/api/games/%3Cscript%3E/state`), p({ code: "<script>" }))).status).toBe(404);
  });

  it("tick: 404 for an unknown game, 429 past 120 per minute per IP", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 250)}`;
    ips.add(ip);
    await resetRateLimit(`tick:${ip}`);
    const unknown = await tickRoute.POST(req(`/api/games/ZZZZZZ/tick`, { method: "POST", ip }), p({ code: "ZZZZZZ" }));
    expect(unknown.status).toBe(404);
    await getDb().execute(sql`UPDATE rate_limit SET count = 120 WHERE key = ${`tick:${ip}`}`);
    const limited = await tickRoute.POST(req(`/api/games/ZZZZZZ/tick`, { method: "POST", ip }), p({ code: "ZZZZZZ" }));
    expect(limited.status).toBe(429);
    expect((await body(limited)).error.code).toBe("TOO_MANY_TICKS");
  });
});
