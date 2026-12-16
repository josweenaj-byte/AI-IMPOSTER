import {
  devices,
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { DEFAULT_SETTINGS } from "../src/lib/game/rules";
import {
  adminCredentials,
  adminGame,
  answerApi,
  createGame,
  deleteGames,
  gameState,
  joinApi,
  ok,
  trimQuestions,
  uniqueIp,
  type LeaderRow,
} from "./helpers";

/**
 * The whole product, end to end, in one room: the host drives a rehearsal game through the console
 * UI, a projector context shows /screen/CODE, three phone contexts play on /play/CODE, and two extra
 * players answer over the API so the finale has a real cut. Then auto-run is checked on its own game.
 *
 *   E2E_PORT=3101 npx playwright test e2e/full-game.spec.ts --project=desktop
 *
 * Expected points come from DEFAULT_SETTINGS (src/lib/game/rules.ts): base points per round, speed
 * bonus only in round 4. The dev server is slow (~240 ms to Neon, several seconds per action under
 * load), so every wait is an expect with a generous timeout, never a sleep.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(300_000);

const WAIT = { timeout: 45_000 };
const IP = uniqueIp();
const POINTS = DEFAULT_SETTINGS.roundPoints;
const BONUS = DEFAULT_SETTINGS.speedBonusMax;
const TIMER = 90;

let adminCtx: BrowserContext;
let admin: Page;
let api: APIRequestContext; // shares the host's cookie
let anon: APIRequestContext; // the two API-only players
let stageCtx: BrowserContext;
let stage: Page;
const phones: Record<"Ana" | "Ben" | "Cai", { ctx: BrowserContext; page: Page }> = {} as never;
const apiPlayers: Record<"Dee" | "Eli" | "Fay", { token: string; id: string }> = {} as never;
const games: string[] = [];
let gameId = "";
let code = "";
const errors: string[] = [];

function watch(page: Page, who: string) {
  page.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
}

async function phoneContext(browser: Browser) {
  const pixel: Partial<(typeof devices)["Pixel 7"]> = { ...devices["Pixel 7"] };
  delete pixel.defaultBrowserType;
  return browser.newContext({ ...pixel, extraHTTPHeaders: { "x-forwarded-for": IP } });
}

const board = async (): Promise<Record<string, LeaderRow>> =>
  Object.fromEntries((await gameState(anon, code)).leaderboard.map((r) => [r.name, r]));

/** Opens a round card's "Pick a question" list and runs its first question (manual mode). */
async function runFirstQuestion(round: 1 | 2 | 3 | 4) {
  const run = admin.getByRole("button", { name: new RegExp(`^(Run|Replay) round ${round} question 1$`) });
  if (!(await run.isVisible())) await admin.locator("details summary", { hasText: "Pick a question" }).nth(round - 1).click();
  await expect(run).toBeEnabled(WAIT);
  await run.click();
  await expect.poll(async () => (await adminGame(api, gameId)).phase, WAIT).toBe("QUESTION");
  await expect.poll(async () => (await adminGame(api, gameId)).current_round, WAIT).toBe(round);
}

/** Waits until the server has stored `n` answers to the running question. */
async function answered(n: number) {
  await expect.poll(async () => (await gameState(anon, code)).public.answered_count, WAIT).toBe(n);
}

async function reveal() {
  const button = admin.getByRole("button", { name: /^Reveal/ });
  await expect(button).toBeEnabled(WAIT);
  await button.click();
  await expect.poll(async () => (await gameState(anon, code)).public.phase, WAIT).toBe("REVEAL");
}

async function correctSlot(): Promise<string> {
  const slot = (await adminGame(api, gameId)).active_correct_slot;
  expect(slot).toBeTruthy();
  return slot!;
}

/** Later tests can run on their own (-g): sign the host's context in if the UI test didn't. */
async function ensureHost() {
  if ((await api.get("/api/admin/games")).status() === 401) await ok(await api.post("/api/admin/login", { data: adminCredentials() }));
}

const binaryButton = (page: Page, slot: string) => page.getByRole("button", { name: slot === "AI" ? /^AI\b/ : /^Human\b/ });
/** The "+N points" line on a right answer's reveal card (it counts up once the score lands). */
const resultPoints = (page: Page, n: number) =>
  expect(page.locator("main p", { hasText: /points$/ }).first()).toHaveText(new RegExp(`^\\+\\s*${n}\\s*points$`), WAIT);
const lockedIn = (page: Page) => page.getByRole("status").filter({ hasText: "Locked in" });

test.beforeAll(async ({ browser, baseURL }) => {
  adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": IP } });
  admin = await adminCtx.newPage();
  watch(admin, "admin");
  api = adminCtx.request;
  anon = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": IP } });
  stageCtx = await browser.newContext({ viewport: { width: 1600, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": IP } });
  stage = await stageCtx.newPage();
  watch(stage, "stage");
  for (const name of ["Ana", "Ben", "Cai"] as const) {
    const ctx = await phoneContext(browser);
    const page = await ctx.newPage();
    watch(page, name);
    phones[name] = { ctx, page };
  }
});

test.afterAll(async () => {
  // Sign in through the API in case the UI never got that far, then remove our games.
  if (games.length) await api.post("/api/admin/login", { data: adminCredentials() }).catch(() => undefined);
  await deleteGames(api, games);
  for (const p of Object.values(phones)) await p.ctx?.close();
  await stageCtx?.close();
  await adminCtx?.close();
  await anon?.dispose();
});

test("the host signs in and creates a rehearsal game from DEMO01's questions", async () => {
  const { username, password } = adminCredentials();
  await admin.goto("/admin");
  await expect(admin).toHaveURL(/\/admin\/login/);
  await admin.getByLabel("Username").fill(username);
  // The last digit signs in on its own; no button press.
  await admin.getByLabel("Password", { exact: true }).fill(password);
  await expect(admin.getByRole("navigation", { name: "Game sections" }).or(admin.getByRole("heading", { name: "Set up the game" }))).toBeVisible(WAIT);

  // The console runs one game, so the rehearsal is made through the API, then opened in the console.
  const name = `qa full game ${Date.now()}`;
  const g = await createGame(api, { name, copyDemo: true });
  gameId = g.id;
  games.push(gameId);
  await admin.goto(`/admin/games/${gameId}`);
  code = (await adminGame(api, gameId)).code;

  // One question per round keeps the run short; long timers and no fast-advance so each step holds.
  await trimQuestions(api, gameId, { 1: 1, 2: 1, 3: 1, 4: 1 });
  await ok(
    await api.patch(`/api/admin/games/${gameId}`, {
      data: { settings: { roundTimers: { "1": TIMER, "2": TIMER, "3": TIMER, "4": TIMER }, fastAdvanceWhenAllAnswered: false } },
    }),
  );
  await admin.reload();
  await expect(admin.getByRole("heading", { level: 1, name })).toBeVisible(WAIT);
  await expect(admin.getByLabel("0 of 1 played")).toHaveCount(4, WAIT);
});

test("three phones and three API players join and the stage lobby shows everyone", async () => {
  await stage.goto(`/screen/${code}`);
  await expect(stage.getByLabel(`Game code ${code}`)).toBeVisible(WAIT);

  for (const [name, face] of [
    ["Ana", 0],
    ["Ben", 1],
    ["Cai", 2],
  ] as const) {
    const page = phones[name].page;
    await page.goto(`/play/${code}`);
    await expect(page.getByRole("heading", { name: /Make your player/i })).toBeVisible(WAIT);
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("radiogroup", { name: "Pick a face" }).getByRole("radio").nth(face).click();
    await page.getByRole("button", { name: /Join the game/ }).click();
    await expect(page.getByRole("heading", { name: /You're in the game/i })).toBeVisible(WAIT);
  }
  for (const name of ["Dee", "Eli", "Fay"] as const) {
    const res = await joinApi(anon, code, name, name === "Dee" ? "reef" : "gull");
    apiPlayers[name] = { token: res.token, id: res.player.id };
  }

  const lobby = stage.getByRole("list", { name: "Players in the game" });
  for (const name of ["Ana", "Ben", "Cai", "Dee", "Eli", "Fay"]) await expect(lobby.getByText(name, { exact: true })).toBeVisible(WAIT);
  await expect(phones.Ana.page.getByRole("list", { name: "Other players" }).getByRole("listitem")).toHaveCount(5, WAIT);
});

test("round 1: the question reaches every phone and the stage; right, wrong and no answer reveal correctly", async () => {
  await runFirstQuestion(1);
  await expect(stage.getByRole("timer")).toBeVisible(WAIT);
  await expect(stage.getByRole("img", { name: "The picture" })).toBeVisible(WAIT);
  for (const name of ["Ana", "Ben", "Cai"] as const) {
    await expect(binaryButton(phones[name].page, "AI")).toBeVisible(WAIT);
    await expect(binaryButton(phones[name].page, "HUMAN")).toBeVisible();
  }

  const right = await correctSlot();
  const wrong = right === "AI" ? "HUMAN" : "AI";
  await binaryButton(phones.Ana.page, right).click();
  await binaryButton(phones.Ben.page, wrong).click();
  await expect(lockedIn(phones.Ana.page)).toBeVisible(WAIT);
  await expect(lockedIn(phones.Ben.page)).toBeVisible(WAIT);
  await ok(await answerApi(anon, code, apiPlayers.Dee.token, right));
  await ok(await answerApi(anon, code, apiPlayers.Eli.token, wrong));
  // Cai doesn't answer. "Locked in" is optimistic, so wait until the server holds all four answers
  // before revealing (a reveal that lands first closes the question on a request still in flight).
  await answered(4);

  await reveal();
  await expect(phones.Ana.page.getByRole("heading", { name: /Sharp eyes/ })).toBeVisible(WAIT);
  await resultPoints(phones.Ana.page, POINTS["1"]);
  await expect(phones.Ben.page.getByRole("heading", { name: /It fooled you/ })).toBeVisible(WAIT);
  await expect(phones.Cai.page.getByRole("heading", { name: /Missed this one/ })).toBeVisible(WAIT);
  const votes = stage.getByRole("list", { name: "How the room voted" });
  await expect(votes.getByRole("listitem")).toHaveCount(2, WAIT);

  // Scores follow the rules: base points, no speed bonus outside round 4.
  expect(BONUS["1"]).toBe(0);
  const b = await board();
  expect(b.Ana.score).toBe(POINTS["1"]);
  expect(b.Dee.score).toBe(POINTS["1"]);
  // A wrong answer costs what a right one earns; not answering costs nothing.
  expect([b.Ben.score, b.Eli.score, b.Cai.score]).toEqual([-POINTS["1"], -POINTS["1"], 0]);
  expect((await gameState(anon, code)).public.reveal!.voteCounts).toEqual({ [right]: 2, [wrong]: 2 });
});

test("the leaderboard shows the round 1 points on the stage and the phones", async () => {
  const button = admin.getByRole("button", { name: /^Leaderboard/ });
  await expect(button).toBeEnabled(WAIT);
  await button.click();
  const top = stage.getByRole("list", { name: "Top players" });
  await expect(top).toBeVisible(WAIT);
  await expect(top.getByRole("listitem").filter({ hasText: "Ana" })).toContainText(String(POINTS["1"]), WAIT);
  await expect(top.getByRole("listitem").filter({ hasText: "Cai" })).toContainText("0", WAIT);
  await expect(phones.Ana.page.getByRole("banner").getByLabel(`${POINTS["1"]} points`)).toBeVisible(WAIT);
  await expect(phones.Ben.page.getByRole("banner").getByLabel(`${-POINTS["1"]} points`)).toBeVisible(WAIT);
});

test("round 2 (mark the AI pictures): toggles and Submit on phones, two pictures on stage, the right set wins", async () => {
  await runFirstQuestion(2);
  await expect(stage.locator("[data-stage-canvas] canvas")).toHaveCount(2, WAIT);
  for (const name of ["Ana", "Ben", "Cai"] as const) {
    await expect(phones[name].page.getByRole("button", { name: "Picture A is AI" })).toBeVisible(WAIT);
    await expect(phones[name].page.getByRole("button", { name: "Picture B is AI" })).toBeVisible();
  }
  const right = await correctSlot();
  const wrong = right === "A" ? "B" : "A";
  // Players mark any number of pictures, then submit; the phone never says how many are AI.
  for (const [name, slot] of [["Ana", right], ["Ben", right], ["Cai", wrong]] as const) {
    const mark = phones[name].page.getByRole("button", { name: `Picture ${slot} is AI` });
    await mark.click();
    await expect(mark).toHaveAttribute("aria-pressed", "true");
    await phones[name].page.getByRole("button", { name: /^Submit 1 as AI/ }).click();
  }
  for (const name of ["Ana", "Ben", "Cai"] as const) await expect(lockedIn(phones[name].page)).toBeVisible(WAIT);
  await ok(await answerApi(anon, code, apiPlayers.Eli.token, right));
  await ok(await answerApi(anon, code, apiPlayers.Fay.token, right));
  await answered(5);

  await reveal();
  await expect(stage.locator(`[data-slot="${right}"]`)).toHaveAttribute("data-correct", "true", WAIT);
  await expect(phones.Ana.page.getByRole("heading", { name: /Sharp eyes/ })).toBeVisible(WAIT);
  await resultPoints(phones.Ana.page, POINTS["2"]);
  await expect(phones.Cai.page.getByRole("heading", { name: /It fooled you/ })).toBeVisible(WAIT);

  const b = await board();
  expect(b.Ana.score).toBe(POINTS["1"] + POINTS["2"]);
  expect(b.Ben.score).toBe(POINTS["2"] - POINTS["1"]);
  expect(b.Eli.score).toBe(POINTS["2"] - POINTS["1"]);
  expect(b.Dee.score).toBe(POINTS["1"]);
  expect(b.Fay.score).toBe(POINTS["2"]);
  expect(b.Cai.score).toBe(-POINTS["2"]);
});

test("qualify the top 5: finalists celebrate, Cai watches from the stands", async () => {
  await expect(admin.getByRole("radiogroup", { name: "Finalists" })).toHaveCount(0);
  const qualify = admin.getByRole("button", { name: /^Qualify top 5/ });
  await expect(qualify).toBeEnabled(WAIT);
  await qualify.click();
  await expect.poll(async () => (await gameState(anon, code)).public.phase, WAIT).toBe("QUALIFICATION");

  const b = await board();
  expect(Object.values(b).filter((p) => p.qualified).map((p) => p.name).sort()).toEqual(["Ana", "Ben", "Dee", "Eli", "Fay"]);
  await expect(phones.Ana.page.getByRole("heading", { name: /You made the finale/ })).toBeVisible(WAIT);
  await expect(phones.Ben.page.getByRole("heading", { name: /You made the finale/ })).toBeVisible(WAIT);
  await expect(phones.Cai.page.getByRole("heading", { name: /Watch from the stands/ })).toBeVisible(WAIT);
  const finalists = stage.getByRole("list", { name: "Finalists" });
  await expect(finalists.getByRole("listitem")).toHaveCount(5, WAIT);
  await expect(finalists).not.toContainText("Cai");
});

let anaMs = 0;
let benMs = 0;

test("finale: finalists answer with a speed bonus, the non-finalist spectates and is refused by the API", async () => {
  await runFirstQuestion(4);
  for (const name of ["Ana", "Ben"] as const) {
    await expect(binaryButton(phones[name].page, "AI")).toBeVisible(WAIT);
    await expect(phones[name].page.getByText("speed counts")).toBeVisible();
  }
  const cai = phones.Cai.page;
  await expect(cai.getByText(/You're watching this one/)).toBeVisible(WAIT);
  await expect(binaryButton(cai, "AI")).toHaveCount(0);
  await expect(binaryButton(cai, "HUMAN")).toHaveCount(0);
  const caiToken = await cai.evaluate((c) => localStorage.getItem(`aiimp:${c}`), code);
  expect(caiToken).toBeTruthy();
  const refused = await answerApi(anon, code, caiToken!, "AI");
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("NOT_FINALIST");

  const right = await correctSlot();
  const wrong = right === "AI" ? "HUMAN" : "AI";
  const answerResponse = (page: Page) =>
    page.waitForResponse((r) => r.url().endsWith(`/api/games/${code}/answer`) && r.request().method() === "POST", WAIT);
  const [anaRes] = await Promise.all([answerResponse(phones.Ana.page), binaryButton(phones.Ana.page, right).click()]);
  anaMs = ((await anaRes.json()) as { answer: { responseMs: number } }).answer.responseMs;
  const [benRes] = await Promise.all([answerResponse(phones.Ben.page), binaryButton(phones.Ben.page, right).click()]);
  benMs = ((await benRes.json()) as { answer: { responseMs: number } }).answer.responseMs;
  expect(anaMs).toBeLessThanOrEqual(benMs);
  await ok(await answerApi(anon, code, apiPlayers.Dee.token, wrong));
  await answered(3);

  await reveal();
  const pts = (ms: number) => POINTS["4"] + Math.round(BONUS["4"] * Math.min(1, Math.max(0, (TIMER * 1000 - ms) / (TIMER * 1000))));
  const anaPts = pts(anaMs);
  const benPts = pts(benMs);
  expect(anaPts).toBeGreaterThan(POINTS["4"]); // a bonus was paid
  await expect(phones.Ana.page.getByRole("heading", { name: /Sharp eyes/ })).toBeVisible(WAIT);
  await resultPoints(phones.Ana.page, anaPts);
  await expect(cai.getByRole("heading", { name: /how the finalists did/i })).toBeVisible(WAIT);

  const b = await board();
  expect(b.Ana).toMatchObject({ score: POINTS["1"] + POINTS["2"] + anaPts, finale_score: anaPts });
  expect(b.Ben).toMatchObject({ score: POINTS["2"] - POINTS["1"] + benPts, finale_score: benPts });
  expect(b.Dee).toMatchObject({ score: POINTS["1"] - POINTS["4"], finale_score: -POINTS["4"] });
  expect(b.Eli).toMatchObject({ score: POINTS["2"] - POINTS["1"], finale_score: 0 });
  expect(b.Fay).toMatchObject({ score: POINTS["2"], finale_score: 0 });
  expect(b.Cai).toMatchObject({ score: -POINTS["2"], finale_score: 0 });
});

test("podium: Ana 1st and Ben 2nd on the stage and on every phone", async () => {
  const podium = admin.getByRole("button", { name: /^Show the podium/ });
  await expect(podium).toBeEnabled(WAIT);
  await podium.click();
  await expect.poll(async () => (await gameState(anon, code)).public.phase, WAIT).toBe("FINALE_PODIUM");

  await expect(stage.locator("[data-person='1']")).toContainText("Ana", WAIT);
  await expect(stage.locator("[data-person='2']")).toContainText("Ben", WAIT);
  for (const name of ["Ana", "Ben", "Cai"] as const) {
    const page = phones[name].page;
    await expect(page.getByRole("heading", { name: /And the winners/ })).toBeVisible(WAIT);
  }
  await expect(phones.Ana.page.getByText("You won Design Heist.")).toBeVisible(WAIT);
  await expect(phones.Ben.page.getByText("Second place. So close.")).toBeVisible(WAIT);
  await expect(phones.Cai.page.getByText(/6th of 6\. Thanks for playing\./)).toBeVisible(WAIT);
  // The two podium cards on a phone, in order.
  const cards = phones.Cai.page.locator("main").getByText(/^(1st|2nd)$/);
  await expect(cards).toHaveCount(2);
  await expect(phones.Cai.page.locator("main")).toContainText(/1st[\s\S]*Ana[\s\S]*2nd[\s\S]*Ben/);

  expect(errors, errors.join("\n")).toEqual([]);
});

test("podium with a hand-picked finalist: the stage and the phones agree on 1st and 2nd", async () => {
  // Regression: the stage once took the top 3 of ALL players, so a host-removed finalist with
  // points was crowned on the projector. Both now use podiumPool (src/lib/game/rules.ts).
  await ensureHost();
  const g = await createGame(api, {
    name: `qa podium ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 1, 2: 0, 3: 0, 4: 1 },
    settings: { roundTimers: { "1": 90, "4": 90 }, fastAdvanceWhenAllAnswered: false },
  });
  games.push(g.id);
  const alpha = await joinApi(anon, g.code, "Alpha", "reef");
  const bravo = await joinApi(anon, g.code, "Bravo", "tide");
  const charlie = await joinApi(anon, g.code, "Charlie", "dune");
  const questions = await ok<{ questions: { id: string; round: number }[] }>(await api.get(`/api/admin/games/${g.id}/questions`));
  const q = (round: number) => questions.questions.find((x) => x.round === round)!.id;
  const runAndAnswer = async (round: number, answers: [{ token: string }, boolean][]) => {
    await ok(await api.post(`/api/admin/games/${g.id}/actions`, { data: { action: "start_question", questionId: q(round) } }));
    const right = (await adminGame(api, g.id)).active_correct_slot!;
    const wrong = right === "AI" ? "HUMAN" : "AI";
    for (const [p, correct] of answers) await ok(await answerApi(anon, g.code, p.token, correct ? right : wrong));
    await ok(await api.post(`/api/admin/games/${g.id}/actions`, { data: { action: "reveal" } }));
  };
  await runAndAnswer(1, [
    [alpha, true],
    [bravo, true],
    [charlie, false],
  ]);
  await ok(await api.post(`/api/admin/games/${g.id}/actions`, { data: { action: "qualify", count: 5 } }));
  // The host takes Alpha out of the finale by hand.
  await ok(await api.post(`/api/admin/games/${g.id}/actions`, { data: { action: "toggle_finalist", playerId: alpha.player.id } }));
  await runAndAnswer(4, [
    [bravo, true],
    [charlie, false],
  ]);
  await ok(await api.post(`/api/admin/games/${g.id}/actions`, { data: { action: "podium" } }));

  // Charlie's phone: finalists only on the podium.
  const phone = phones.Cai.page;
  await phone.goto(`/play/${g.code}`);
  await phone.evaluate(([c, t]) => localStorage.setItem(`aiimp:${c}`, t), [g.code, charlie.token]);
  await phone.reload();
  await expect(phone.getByRole("heading", { name: /And the winners/ })).toBeVisible(WAIT);
  await expect(phone.locator("main")).toContainText(/1st[\s\S]*Bravo[\s\S]*2nd[\s\S]*Charlie/, WAIT);

  await stage.goto(`/screen/${g.code}`);
  await expect(stage.locator("[data-person='1']")).toContainText("Bravo", WAIT);
  await expect(stage.locator("[data-person='2']")).toContainText("Charlie", { timeout: 15_000 });
});

test("auto-run: a round advances by itself (fast-advance on the last answer, timer, then the leaderboard)", async () => {
  await ensureHost();
  const g = await createGame(api, {
    name: `qa auto-run ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 2, 2: 0, 3: 0, 4: 0 },
    // 20 s: long enough for a slow dev server to take Zed's answer, short enough to watch it expire.
    settings: { roundTimers: { "1": 20 }, autoAdvanceDelaySec: 1, autoRevealOnTimeout: true, fastAdvanceWhenAllAnswered: true },
  });
  games.push(g.id);
  const zed = await joinApi(anon, g.code, "Zed", "palm");

  // The open console is one of the clients that ticks the game forward.
  await admin.goto(`/admin/games/${g.id}`);
  const start = admin.getByRole("button", { name: /^Start round/ }).first();
  await expect(start).toBeEnabled(WAIT);
  await start.click();
  await expect.poll(async () => (await gameState(anon, g.code)).public, WAIT).toMatchObject({ phase: "QUESTION", auto_run: true });
  const q1 = (await gameState(anon, g.code)).public.active_question_id!;

  // The only player answers: the question reveals at once and moves on to question 2 by itself.
  const right = (await adminGame(api, g.id)).active_correct_slot!;
  await ok(await answerApi(anon, g.code, zed.token, right));
  await expect
    .poll(async () => {
      const s = (await gameState(anon, g.code)).public;
      return s.phase === "QUESTION" && s.active_question_id !== q1 ? "q2" : `${s.phase}:${s.active_question_id === q1 ? "q1" : "?"}`;
    }, { timeout: 60_000 })
    .toBe("q2");

  // Nobody answers question 2: the timer runs out, it reveals, and the round finishes on the leaderboard.
  await expect.poll(async () => (await gameState(anon, g.code)).public.phase, { timeout: 90_000 }).toBe("LEADERBOARD");
  const end = await gameState(anon, g.code);
  expect(end.public.auto_run).toBe(false);
  expect(end.leaderboard.find((p) => p.name === "Zed")).toMatchObject({ score: POINTS["1"], correct_count: 1 });
  expect((await ok<{ game: { completed_question_ids: string[] } }>(await api.get(`/api/admin/games/${g.id}`))).game.completed_question_ids).toHaveLength(2);
});
