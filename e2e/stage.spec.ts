import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Projector smoke: drives its own rehearsal game through the API (questions copied from the seeded
 * DEMO01 game) and checks the stage at each step. The game is deleted afterwards.
 *
 *   E2E_PORT=3101 npx playwright test e2e/stage.spec.ts --project=desktop
 */
test.describe.configure({ mode: "serial" });

const ADMIN = { username: process.env.ADMIN_USERNAME ?? "admin", password: process.env.ADMIN_PASSWORD ?? "11216" };

let api: APIRequestContext;
let gameId = "";
let code = "";
const tokens: string[] = [];

async function ok<T>(res: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  expect(res.ok(), `${res.url()} -> ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

const act = async (body: Record<string, unknown>) =>
  ok(await api.post(`/api/admin/games/${gameId}/actions`, { data: body }));

type PublicState = {
  phase: string;
  active_options: { slot: string }[];
  reveal: { correctSlot: string } | null;
};
const publicState = async () => (await ok<{ public: PublicState }>(await api.get(`/api/games/${code}/state`))).public;

async function answerAll(choiceFor: (i: number, options: string[]) => string) {
  const options = (await publicState()).active_options.map((o) => o.slot);
  for (const [i, token] of tokens.entries()) {
    await ok(
      await api.post(`/api/games/${code}/answer`, {
        data: { choice: choiceFor(i, options) },
        headers: { authorization: `Bearer ${token}` },
      }),
    );
  }
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

test.beforeAll(async ({ playwright }, info) => {
  api = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
  await ok(await api.post("/api/admin/login", { data: ADMIN }));
  const { games } = await ok<{ games: { id: string; code: string }[] }>(await api.get("/api/admin/games"));
  const demo = games.find((g) => g.code === "DEMO01");
  expect(demo, "the seeded DEMO01 game provides the questions").toBeTruthy();

  const { game } = await ok<{ game: { id: string; code: string } }>(
    await api.post("/api/admin/games", { data: { name: "e2e stage smoke", rehearsal: true } }),
  );
  gameId = game.id;
  code = game.code;
  await ok(await api.post(`/api/admin/games/${gameId}/copy-questions`, { data: { fromGameId: demo!.id } }));
  // Long timers and no fast-advance, so each step stays put while we look at it.
  await ok(
    await api.patch(`/api/admin/games/${gameId}`, {
      data: { settings: { roundTimers: { "1": 90, "2": 90, "3": 90, "4": 90 }, fastAdvanceWhenAllAnswered: false } },
    }),
  );
  for (const [name, avatar] of [
    ["Nila", "shell"],
    ["Arjun", "tide"],
    ["Meera", "dune"],
  ]) {
    const { token } = await ok<{ token: string }>(await api.post(`/api/games/${code}/join`, { data: { name, avatar } }));
    tokens.push(token);
  }
});

test.afterAll(async () => {
  if (gameId) await api.delete(`/api/admin/games/${gameId}`);
  await api?.dispose();
});

test("lobby shows the QR, the code and the players", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/screen/${code}`);
  const qr = page.getByRole("img", { name: /QR code that opens .*\/\?code=/ });
  await expect(qr).toBeVisible();
  await expect(qr.locator("svg")).toHaveCount(1);
  await expect(page.getByLabel(`Game code ${code}`)).toBeVisible();
  await expect(page.getByRole("list", { name: "Players in the game" }).getByText("Meera")).toBeVisible();
  await expect(page.getByText("Rehearsal")).toBeVisible();
  // Locked to the viewport: no scrollbars.
  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - innerWidth,
    y: document.documentElement.scrollHeight - innerHeight,
  }));
  expect(overflow).toEqual({ x: 0, y: 0 });
  expect(errors).toEqual([]);
});

test("question shows the countdown and the images as canvases", async ({ page }) => {
  const errors = collectErrors(page);
  await act({ action: "start_round", round: 1 });
  await act({ action: "stop_auto" });
  await page.goto(`/screen/${code}`);
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("img", { name: "The picture" })).toBeVisible();
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(1);
  await expect(page.locator("[data-stage-canvas] img")).toHaveCount(0);

  // Round 3: four pictures, A to D.
  await act({ action: "start_round", round: 3 });
  await act({ action: "stop_auto" });
  for (const slot of ["A", "B", "C", "D"]) await expect(page.getByRole("img", { name: `Picture ${slot}` })).toBeVisible();
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("reveal highlights the correct slot and shows the votes", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/screen/${code}`);
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(4);
  await answerAll((i, options) => options[i % options.length]);
  await act({ action: "reveal" });
  const correct = (await publicState()).reveal!.correctSlot;

  const tile = page.locator(`[data-slot="${correct}"]`);
  await expect(tile).toHaveAttribute("data-correct", "true");
  await expect(page.locator("[data-correct]")).toHaveCount(1);
  await expect(page.getByText(/was the\s*imposter\s*image/)).toBeVisible();
  await expect(page.getByRole("list", { name: "How many players flagged each picture as AI" }).getByRole("listitem")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("reduced motion still renders every part of the lobby", async ({ page }) => {
  await act({ action: "lobby" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/screen/${code}`);
  await expect(page.getByLabel(`Game code ${code}`)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Find the imposter image/i })).toBeVisible();
});
