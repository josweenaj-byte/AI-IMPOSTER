import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { SignJWT } from "jose";
import sharp from "sharp";

import {
  act,
  adminApi,
  adminCredentials,
  adminGame,
  answerApi,
  createGame,
  deleteGames,
  gameState,
  joinApi,
  listQuestions,
  ok,
  serverEnv,
  serverNow,
  uniqueIp,
  type GameRef,
} from "./helpers";

/**
 * API-level security checks against the running server: admin auth, the login limiter, player
 * tokens, answer rules, answer leakage before the reveal, image serving, headers and secrets.
 *
 *   E2E_PORT=3101 npx playwright test e2e/security.spec.ts --project=desktop
 *
 * Every game here is a rehearsal created by this file (questions copied read-only from DEMO01) and
 * deleted in afterAll.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const IP = uniqueIp();
let admin: APIRequestContext;
let anon: APIRequestContext;
const created: string[] = [];
let main: GameRef;

test.beforeAll(async ({ baseURL }) => {
  admin = await adminApi(baseURL!, IP);
  anon = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": IP } });
  main = await createGame(admin, {
    name: `qa security ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 1, 2: 1, 3: 1, 4: 1 },
    settings: { roundTimers: { "1": 90, "2": 90, "3": 90, "4": 90 }, fastAdvanceWhenAllAnswered: false },
  });
  created.push(main.id);
});

test.afterAll(async () => {
  await deleteGames(admin, created);
  await admin?.dispose();
  await anon?.dispose();
});

const FORBIDDEN_KEYS = ["active_correct_slot", "correct_answer", "is_ai", "active_slot_images", "imageId", "auto_finish_phase", "completed_question_ids"];

/** Every key anywhere in a JSON value. */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

function expectNoAnswerKeys(label: string, text: string) {
  for (const key of FORBIDDEN_KEYS) expect(text, `${label} must not mention ${key}`).not.toContain(key);
}

// ---------------------------------------------------------------------------------------------

test("security headers on pages and API responses", async () => {
  for (const url of ["/", `/play/${main.code}`, `/screen/${main.code}`, "/admin/login", "/api/health", `/api/games/${main.code}/state`, "/nope-404"]) {
    const res = await anon.get(url, { maxRedirects: 0 });
    const h = res.headers();
    expect(h["x-frame-options"], `${url} X-Frame-Options`).toBe("DENY");
    expect(h["x-content-type-options"], `${url} nosniff`).toBe("nosniff");
    expect(h["referrer-policy"], `${url} Referrer-Policy`).toBe("strict-origin-when-cross-origin");
    expect(h["x-powered-by"], `${url} X-Powered-By`).toBeUndefined();
  }
  // Player/stage state and sealed queries are bearer-ish data: never cached by shared caches.
  expect((await anon.get(`/api/games/${main.code}/state`)).headers()["cache-control"]).toBe("private, no-store");
  expect((await anon.post(`/api/games/${main.code}/live`, { data: { kind: "public" } })).headers()["cache-control"]).toBe("private, no-store");
});

test("every admin API answers 401 without a session, or with a forged / expired / wrong-role token", async () => {
  const env = serverEnv();
  const id = main.id;
  const qid = "00000000-0000-4000-8000-000000000000";
  const enc = (s: string) => new TextEncoder().encode(s);
  const forged = await new SignJWT({ role: "admin" }).setProtectedHeader({ alg: "HS256" }).setSubject("admin").setIssuedAt().setExpirationTime("1h").sign(enc("not-the-session-secret-at-all-0123456789"));
  const expired = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("admin")
    .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
    .sign(enc(env.SESSION_SECRET));
  const wrongRole = await new SignJWT({ role: "player" }).setProtectedHeader({ alg: "HS256" }).setSubject("admin").setIssuedAt().setExpirationTime("1h").sign(enc(env.SESSION_SECRET));
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const algNone = `${b64({ alg: "none", typ: "JWT" })}.${b64({ role: "admin", sub: "admin", exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
  const { token: playerToken } = await joinApi(anon, main.code, "Token Probe", "reef");

  const calls: [string, string, Record<string, unknown>?][] = [
    ["GET", "/api/admin/games"],
    ["POST", "/api/admin/games", { name: "should not exist" }],
    ["GET", `/api/admin/games/${id}`],
    ["PATCH", `/api/admin/games/${id}`, { name: "hijacked" }],
    ["DELETE", `/api/admin/games/${id}`],
    ["POST", `/api/admin/games/${id}/actions`, { action: "lobby" }],
    ["GET", `/api/admin/games/${id}/questions`],
    ["POST", `/api/admin/games/${id}/questions`, {}],
    ["PATCH", `/api/admin/games/${id}/questions`, { round: 1, order: [] }],
    ["DELETE", `/api/admin/games/${id}/questions/${qid}`],
    ["POST", `/api/admin/games/${id}/copy-questions`, { fromGameId: qid }],
    ["POST", `/api/admin/games/${id}/live`, { kind: "game" }],
    ["GET", `/api/admin/games/${id}/state`],
    ["GET", `/api/admin/images/${qid}`],
  ];
  const cookies: [string, string | null][] = [
    ["no cookie", null],
    ["forged signature", forged],
    ["expired", expired],
    ["wrong role", wrongRole],
    ["alg none", algNone],
    ["player token", playerToken],
  ];
  for (const [label, cookie] of cookies) {
    for (const [method, url, data] of calls) {
      const res = await anon.fetch(url, {
        method,
        data,
        headers: cookie ? { cookie: `ai_admin=${cookie}` } : {},
        maxRedirects: 0,
      });
      expect(res.status(), `${label}: ${method} ${url}`).toBe(401);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("UNAUTHENTICATED");
    }
  }
  // Pages: the proxy turns the same forged cookies away before any console HTML renders.
  for (const [label, cookie] of cookies.slice(1)) {
    const res = await anon.get(`/admin/games/${id}`, { headers: { cookie: `ai_admin=${cookie}` }, maxRedirects: 0 });
    expect(res.status(), `${label}: /admin/games/${id}`).toBe(307);
    expect(res.headers()["location"]).toContain("/admin/login");
  }
  // The game survived every attempt.
  expect((await adminGame(admin, id)).id).toBe(id);
});

test("login is rate limited: 10 failures, then 429 (even for the right password), other IPs unaffected", async ({ baseURL }) => {
  const ip = uniqueIp();
  const ctx = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": ip } });
  try {
    const { username, password } = adminCredentials();
    for (let i = 1; i <= 10; i++) {
      const res = await ctx.post("/api/admin/login", { data: { username, password: `wrong-${i}` } });
      expect(res.status(), `attempt ${i}`).toBe(401);
    }
    const blocked = await ctx.post("/api/admin/login", { data: { username, password: "wrong-11" } });
    expect(blocked.status()).toBe(429);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe("TOO_MANY_ATTEMPTS");
    // Locked out means locked out: the right password from this IP is refused too.
    expect((await ctx.post("/api/admin/login", { data: { username, password } })).status()).toBe(429);
    // Nobody else is locked out (each spec signs in from its own X-Forwarded-For).
    const other = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": uniqueIp() } });
    expect((await other.post("/api/admin/login", { data: { username, password } })).status()).toBe(200);
    await other.dispose();
  } finally {
    await ctx.dispose();
  }
});

test("joins: no player cap (a 31st joins fine), and a taken name can't be hijacked from a new device", async () => {
  const full = await createGame(admin, { name: `qa crowd ${Date.now()}` });
  created.push(full.id);
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => anon.post(`/api/games/${full.code}/join`, { data: { name: `Seat ${i + 1}`, avatar: "kelp" } })),
  );
  expect(results.map((r) => r.status())).toEqual(Array(30).fill(200));
  const extra = await anon.post(`/api/games/${full.code}/join`, { data: { name: "Seat 31", avatar: "kelp" } });
  expect(extra.status()).toBe(200);
  // Rejoining with an existing token works (it is the same player).
  const seat1 = (await results[0].json()) as { token: string; player: { id: string } };
  const rejoin = await ok<{ rejoined: boolean; player: { id: string } }>(
    await anon.post(`/api/games/${full.code}/join`, { data: { token: seat1.token } }),
  );
  expect(rejoin).toMatchObject({ rejoined: true, player: { id: seat1.player.id } });

  // Name hijack: "Nila" is playing; a second device (no token) asking for "nila " is refused.
  const nila = await joinApi(anon, main.code, "Nila", "shell");
  for (const name of ["Nila", "nila", "  NILA  ", "Ｎｉｌａ"]) {
    const res = await anon.post(`/api/games/${main.code}/join`, { data: { name, avatar: "tide" } });
    expect(res.status(), `join as ${JSON.stringify(name)}`).toBe(409);
    expect(["NAME_IN_USE", "NAME_TAKEN"]).toContain(((await res.json()) as { error: { code: string } }).error.code);
  }
  // A token from another game doesn't unlock the name either.
  const res = await anon.post(`/api/games/${main.code}/join`, { data: { name: "Nila", avatar: "tide", token: seat1.token } });
  expect(res.status()).toBe(409);
  // The real Nila rejoins with her token and keeps her player id.
  const back = await ok<{ rejoined: boolean; player: { id: string } }>(
    await anon.post(`/api/games/${main.code}/join`, { data: { token: nila.token } }),
  );
  expect(back).toMatchObject({ rejoined: true, player: { id: nila.player.id } });
});

test("answers: foreign and tampered tokens rejected, first answer kept, late answers rejected", async () => {
  const g = await createGame(admin, {
    name: `qa answers ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 1, 2: 0, 3: 0, 4: 0 },
    // A short timer so the deadline passes quickly (long enough for a slow dev server to take the
    // first answer). Nobody ticks (no pages open), so the server must close answers on its own clock.
    settings: { roundTimers: { "1": 12 }, fastAdvanceWhenAllAnswered: false },
  });
  created.push(g.id);
  const early = await joinApi(anon, g.code, "Early", "gull");
  const late = await joinApi(anon, g.code, "Late", "surf");
  const outsider = await joinApi(anon, main.code, "Outsider", "pier");

  const [q] = await listQuestions(admin, g.id);
  await act(admin, g.id, { action: "start_question", questionId: q.id });

  // First answer locks (sent first, while the short timer is surely still running).
  const first = await ok<{ answer: { choice: string; duplicate: boolean } }>(await answerApi(anon, g.code, early.token, "AI"));
  expect(first.answer).toMatchObject({ choice: "AI", duplicate: false });

  // Another game's token, a tampered token, and no token: all 401.
  const foreign = await answerApi(anon, g.code, outsider.token, "AI");
  expect(foreign.status()).toBe(401);
  const tampered = early.token.slice(0, -3) + (early.token.endsWith("AAA") ? "BBB" : "AAA");
  expect((await answerApi(anon, g.code, tampered, "AI")).status()).toBe(401);
  expect((await anon.post(`/api/games/${g.code}/answer`, { data: { choice: "AI" } })).status()).toBe(401);
  const second = await ok<{ answer: { choice: string; duplicate: boolean } }>(await answerApi(anon, g.code, early.token, "HUMAN"));
  expect(second.answer).toMatchObject({ choice: "AI", duplicate: true });

  // Wait (on the server clock) until the deadline + 750 ms grace has passed, then answer.
  const endsAt = new Date((await gameState(anon, g.code)).public.question_ends_at!).getTime();
  await expect.poll(async () => (await serverNow(anon)) - endsAt, { timeout: 60_000, intervals: [1_000] }).toBeGreaterThan(1_200);
  const lateRes = await answerApi(anon, g.code, late.token, "HUMAN");
  expect(lateRes.status()).toBe(409);
  expect(((await lateRes.json()) as { error: { code: string } }).error.code).toBe("ANSWER_CLOSED");

  // After the reveal only the first answer counted.
  await act(admin, g.id, { action: "reveal" });
  const after = await gameState(anon, g.code);
  const total = Object.values(after.public.reveal!.voteCounts).reduce((a, b) => a + b, 0);
  expect(total).toBe(1);
  expect(after.public.reveal!.voteCounts.AI).toBe(1);
});

test("round 4: a non-finalist's answer is refused, a finalist's is accepted", async () => {
  const g = await createGame(admin, {
    name: `qa finale ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 0, 2: 0, 3: 0, 4: 1 },
    settings: { roundTimers: { "4": 90 }, fastAdvanceWhenAllAnswered: false },
  });
  created.push(g.id);
  const players = [];
  // Six players, five finalists (the finalist count is fixed at 5): one stays out.
  for (const n of ["P1", "P2", "P3", "P4", "P5", "P6"]) players.push(await joinApi(anon, g.code, n, "drift"));
  await act(admin, g.id, { action: "qualify", count: 5 });
  const board = (await gameState(anon, g.code)).leaderboard;
  const outId = board.find((p) => !p.qualified)!.id;
  const out = players.find((p) => p.player.id === outId)!;
  const inn = players.find((p) => p.player.id !== outId)!;
  expect(board.filter((p) => p.qualified)).toHaveLength(5);

  const [q] = await listQuestions(admin, g.id);
  await act(admin, g.id, { action: "start_question", questionId: q.id });
  const refused = await answerApi(anon, g.code, out.token, "AI");
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("NOT_FINALIST");
  expect((await answerApi(anon, g.code, inn.token, "AI")).status()).toBe(200);
  // The refused answer left no trace: one answer in the count.
  await act(admin, g.id, { action: "reveal" });
  const votes = (await gameState(anon, g.code)).public.reveal!.voteCounts;
  expect(Object.values(votes).reduce((a, b) => a + b, 0)).toBe(1);
});

test("before the reveal, no player/stage payload carries the answer", async () => {
  // Round 3: four pictures, slots shuffled; the correct slot is only in the admin row.
  const [q3] = (await listQuestions(admin, main.id)).filter((q) => q.round === 3);
  const p = await joinApi(anon, main.code, "Leak Hunter", "lagoon");
  await act(admin, main.id, { action: "start_question", questionId: q3.id });
  const correct = (await adminGame(admin, main.id)).active_correct_slot!;
  expect(["A", "B", "C", "D"]).toContain(correct);
  await ok(await answerApi(anon, main.code, p.token, correct));

  const payloads: [string, string][] = [];
  const grab = async (label: string, res: Awaited<ReturnType<APIRequestContext["get"]>>) => {
    expect(res.ok(), label).toBeTruthy();
    payloads.push([label, await res.text()]);
  };
  await grab("GET /state (anonymous)", await anon.get(`/api/games/${main.code}/state`));
  await grab("GET /state (player)", await anon.get(`/api/games/${main.code}/state`, { headers: { authorization: `Bearer ${p.token}` } }));
  for (const kind of ["public", "leaderboard"]) {
    await grab(`POST /live ${kind}`, await anon.post(`/api/games/${main.code}/live`, { data: { kind } }));
  }
  await grab("POST /live me", await anon.post(`/api/games/${main.code}/live`, { data: { kind: "me" }, headers: { authorization: `Bearer ${p.token}` } }));
  // First paint HTML of the phone and the projector embeds the public state too.
  await grab("GET /play HTML", await anon.get(`/play/${main.code}`));
  await grab("GET /screen HTML", await anon.get(`/screen/${main.code}`));

  for (const [label, text] of payloads) expectNoAnswerKeys(label, text);

  // Structure: nothing in the polled state points at the right slot yet.
  const state = await gameState(anon, main.code, p.token);
  expect(state.public.phase).toBe("QUESTION");
  expect(state.public.reveal).toBeNull();
  expect(state.public.active_options.map((o) => o.slot)).toEqual(["A", "B", "C", "D"]);
  expect(state.me).toMatchObject({ answer_choice: correct, answer_is_correct: null, answer_points: null });
  expect(keysOf(state)).not.toContain("correctSlot");
  // Sealed live queries are opaque capabilities, not row data.
  const sealed = (await (await anon.post(`/api/games/${main.code}/live`, { data: { kind: "public" } })).json()) as Record<string, unknown>;
  expect(Object.keys(sealed).sort()).toEqual(["capability", "expiresAt", "queryFingerprint"]);
  // Player live route refuses admin-only kinds.
  for (const kind of ["game", "votes", "questions", "presence"]) {
    expect((await anon.post(`/api/games/${main.code}/live`, { data: { kind } })).status(), kind).toBe(400);
  }

  // Positive control: after the reveal the same payload does carry it.
  await act(admin, main.id, { action: "reveal" });
  const revealed = await gameState(anon, main.code, p.token);
  expect(revealed.public.reveal?.correctSlot).toBe(correct);
  expect(revealed.me).toMatchObject({ answer_is_correct: true });
  await act(admin, main.id, { action: "lobby" });
});

test("images: served only while their question is active, private cache, metadata stripped", async () => {
  const g = await createGame(admin, { name: `qa images ${Date.now()}`, settings: { roundTimers: { "1": 90 } } });
  created.push(g.id);
  const marker = "QA-SECRET-GENERATOR";
  const jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 220, g: 40, b: 120 } } })
    .jpeg()
    .withExif({ IFD0: { Make: marker, Software: `${marker} v1`, ImageDescription: "made by AI" } })
    .toBuffer();
  expect(jpeg.includes("Exif"), "positive control: the upload carries EXIF").toBeTruthy();
  expect(jpeg.includes(marker)).toBeTruthy();
  const up = await admin.post(`/api/admin/games/${g.id}/questions`, {
    multipart: { round: "1", correctAnswer: "AI", images: { name: "exif.jpg", mimeType: "image/jpeg", buffer: jpeg } },
  });
  expect(up.status(), await up.text()).toBe(201);
  const { question } = (await up.json()) as { question: { id: string } };
  const img = (slot = "A", qid = question.id) => anon.get(`/api/games/${g.code}/img/${qid}/${slot}?v=1`);

  expect((await img()).status(), "before the question starts").toBe(404);
  await act(admin, g.id, { action: "start_question", questionId: question.id });

  const live = await img();
  expect(live.status()).toBe(200);
  expect(live.headers()["content-type"]).toBe("image/webp");
  expect(live.headers()["cache-control"]).toMatch(/^private\b/);
  const bytes = await live.body();
  expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
  for (const needle of ["Exif", "EXIF", "XMP ", "x:xmpmeta", "ICCP", "c2pa", "jumb", marker, "made by AI"]) {
    expect(bytes.includes(needle), `served image must not contain ${needle}`).toBeFalsy();
  }
  // Binary questions have one picture: other slots, other ids and other codes are 404.
  expect((await img("B")).status()).toBe(404);
  expect((await img("A", "00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  expect((await anon.get(`/api/games/${main.code}/img/${question.id}/A`)).status()).toBe(404);

  // Admin thumbnail is clean too, and admin-only.
  const thumb = await admin.get(`/api/admin/images/${(await listQuestions(admin, g.id))[0].images[0].id}`);
  expect(thumb.status()).toBe(200);
  expect((await thumb.body()).includes("Exif")).toBeFalsy();

  await act(admin, g.id, { action: "reveal" });
  expect((await img()).status(), "during the reveal").toBe(200);
  await act(admin, g.id, { action: "show_leaderboard" });
  expect((await img()).status(), "after the game moved to LEADERBOARD").toBe(404);
  await act(admin, g.id, { action: "start_question", questionId: question.id });
  expect((await img()).status()).toBe(200);
  await act(admin, g.id, { action: "lobby" });
  expect((await img()).status(), "after the game went back to LOBBY").toBe(404);
});

test("images: the pictures of one question download at one byte size and one pixel size", async () => {
  const g = await createGame(admin, { name: `qa image sizes ${Date.now()}`, settings: { roundTimers: { "3": 90 } } });
  created.push(g.id);
  // Four pictures that compress very differently: noise is heavy, flat colour is tiny.
  const noise = (w: number, h: number, seed: number) => {
    const px = Buffer.alloc(w * h * 3);
    for (let i = 0; i < px.length; i++) px[i] = ((i + seed) * 2654435761) >>> 24;
    return sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
  };
  const flat = (w: number, h: number) =>
    sharp({ create: { width: w, height: h, channels: 3, background: { r: 30, g: 90, b: 200 } } }).png().toBuffer();
  const files = [await noise(800, 600, 1), await flat(640, 960), await flat(500, 500), await noise(300, 700, 7)];
  const form = new FormData();
  form.append("round", "3");
  form.append("aiIndex", "2");
  files.forEach((buf, i) => form.append("images", new File([new Uint8Array(buf)], `p${i}.png`, { type: "image/png" })));
  const up = await admin.post(`/api/admin/games/${g.id}/questions`, { multipart: form });
  expect(up.status(), await up.text()).toBe(201);
  const { question } = (await up.json()) as { question: { id: string } };

  // Positive control: what's stored really differs in size.
  const stored = await Promise.all(
    (await listQuestions(admin, g.id))[0].images.map(async (im: { id: string }) => (await (await admin.get(`/api/admin/images/${im.id}`)).body()).length),
  );
  expect(new Set(stored).size, "stored files differ in size").toBeGreaterThan(1);

  await act(admin, g.id, { action: "start_question", questionId: question.id });
  const served = await Promise.all(
    ["A", "B", "C", "D"].map(async (slot) => {
      const r = await anon.get(`/api/games/${g.code}/img/${question.id}/${slot}?v=1`);
      expect(r.status()).toBe(200);
      const body = await r.body();
      const meta = await sharp(body).metadata();
      return { length: body.length, header: r.headers()["content-length"], size: `${meta.width}x${meta.height}` };
    }),
  );
  expect(new Set(served.map((s) => s.length)).size, JSON.stringify(served)).toBe(1);
  expect(new Set(served.map((s) => s.size)).size, JSON.stringify(served)).toBe(1);
  for (const s of served) if (s.header) expect(Number(s.header)).toBe(s.length);
  await act(admin, g.id, { action: "lobby" });
});

test("no secret (name or value) reaches any HTML or JS the browser loads", async () => {
  const env = serverEnv();
  const db = new URL(env.DATABASE_URL);
  const secrets: [string, string][] = [
    ["NEON_REALTIME_SECRET value", env.NEON_REALTIME_SECRET],
    ["SESSION_SECRET value", env.SESSION_SECRET],
    ["PLAYER_TOKEN_SECRET value", env.PLAYER_TOKEN_SECRET],
    ["IMAGE_TOKEN_SECRET value", env.IMAGE_TOKEN_SECRET],
    ["DATABASE_URL host", db.hostname],
    ["DATABASE_URL password", decodeURIComponent(db.password)],
    ["DATABASE_URL_UNPOOLED host", env.DATABASE_URL_UNPOOLED ? new URL(env.DATABASE_URL_UNPOOLED).hostname : ""],
  ].filter(([, v]) => Boolean(v && v.length >= 6)) as [string, string][];
  const names = ["NEON_REALTIME_SECRET", "SESSION_SECRET", "PLAYER_TOKEN_SECRET", "IMAGE_TOKEN_SECRET", "DATABASE_URL", "ADMIN_PASSWORD"];
  const password = adminCredentials().password;
  const passwordRe = new RegExp(`(?<![0-9A-Za-z])${password.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9A-Za-z])`);

  const pages = ["/", `/play/${main.code}`, `/screen/${main.code}`, "/admin/login", "/nope-404"];
  const scripts = new Set<string>();
  const docs: [string, string][] = [];
  for (const url of pages) {
    const html = await (await anon.get(url)).text();
    docs.push([url, html]);
    for (const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js[^"]*)"/g)) scripts.add(m[1].replace(/&amp;/g, "&"));
  }
  expect(scripts.size, "found the page's JS chunks").toBeGreaterThan(0);
  for (const src of scripts) {
    const res = await anon.get(src);
    expect(res.ok(), src).toBeTruthy();
    docs.push([src, await res.text()]);
  }
  for (const [where, text] of docs) {
    for (const [label, value] of secrets) expect(text.includes(value), `${label} leaked in ${where}`).toBeFalsy();
    for (const name of names) expect(text.includes(name), `env var name ${name} appears in ${where}`).toBeFalsy();
    expect(passwordRe.test(text), `admin password appears in ${where}`).toBeFalsy();
  }
});
