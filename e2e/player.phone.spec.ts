import { expect, request as playwrightRequest, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Player phone smoke test. It drives its own throwaway game through the admin API (questions copied
 * from the DEMO01 rehearsal game, which it only reads) and deletes the game afterwards.
 */

let admin: APIRequestContext;
let gameId = "";
let code = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ baseURL }) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!username || !password, "Admin credentials are not set");

  admin = await playwrightRequest.newContext({ baseURL });
  const login = await admin.post("/api/admin/login", { data: { username, password } });
  expect(login.ok(), "admin login").toBeTruthy();

  const { games } = (await (await admin.get("/api/admin/games")).json()) as { games: { id: string; code: string }[] };
  const demo = games.find((g) => g.code === "DEMO01");
  test.skip(!demo, "The DEMO01 rehearsal game is not seeded on this database");

  const created = await admin.post("/api/admin/games", { data: { name: `e2e player ${Date.now()}`, rehearsal: true } });
  expect(created.status()).toBe(201);
  ({ id: gameId, code } = ((await created.json()) as { game: { id: string; code: string } }).game);

  expect((await admin.post(`/api/admin/games/${gameId}/copy-questions`, { data: { fromGameId: demo!.id } })).ok()).toBeTruthy();
  const patched = await admin.patch(`/api/admin/games/${gameId}`, {
    data: { settings: { roundTimers: { "1": 90 }, mirrorImagesToPlayers: false } },
  });
  expect(patched.ok()).toBeTruthy();
});

test.afterAll(async () => {
  if (gameId) await admin.delete(`/api/admin/games/${gameId}`);
  await admin?.dispose();
});

async function joinAs(page: Page, name: string) {
  await page.goto(`/play/${code}`);
  await expect(page.getByRole("heading", { name: /Make your player/i })).toBeVisible();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("radiogroup", { name: "Pick a face" }).getByRole("radio").nth(2).click();
  await page.getByRole("button", { name: /Join the game/ }).click();
  await expect(page.getByRole("heading", { name: /You're in the game/i })).toBeVisible();
}

test("a wrong code gets a friendly error, with the code kept", async ({ page }) => {
  await page.goto("/?code=zzzz99");
  await expect(page.getByText(/No game with code ZZZZ99/)).toBeVisible();
  await expect(page.getByLabel("Game code")).toHaveValue("ZZZZ99");

  const res = await page.goto("/play/ZZZZ99");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /No game with that code/i })).toBeVisible();
  await page.getByRole("link", { name: /Enter the code again/ }).click();
  await expect(page).toHaveURL(/\/\?code=ZZZZ99$/);
});

test("join from the home page, and a reload keeps the profile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Spot the imposter/i })).toBeVisible();
  await page.getByLabel("Game code").fill(code.toLowerCase());
  await page.getByRole("button", { name: /^Join/ }).click();
  await expect(page).toHaveURL(new RegExp(`/play/${code}$`));

  await page.getByLabel("Your name").fill("Nila");
  await page.getByRole("button", { name: /Join the game/ }).click();
  await expect(page.getByRole("heading", { name: /You're in the game/i })).toBeVisible();
  await expect(page.getByRole("banner").getByText("Nila")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: /You're in the game/i })).toBeVisible();
  await expect(page.getByRole("banner").getByText("Nila")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
});

test("a taken name is flagged on the name field", async ({ page }) => {
  await page.goto(`/play/${code}`);
  await page.getByLabel("Your name").fill("nila");
  await page.getByRole("button", { name: /Join the game/ }).click();
  await expect(page.getByText(/Someone is playing with that name/)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveAttribute("aria-invalid", "true");
});

test("an answer locks once and survives a reload", async ({ page }) => {
  await joinAs(page, "Tapper");

  await admin.post(`/api/admin/games/${gameId}/actions`, { data: { action: "start_round", round: 1 } });
  const ai = page.getByRole("button", { name: /^AI\b/ });
  await expect(ai).toBeVisible();
  await ai.click();

  const locked = page.getByRole("status").filter({ hasText: "Locked in" });
  await expect(locked).toBeVisible();
  await expect(locked.getByLabel("Your answer: AI")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Human\b/ })).toHaveCount(0);

  // A second answer from the same player is ignored by the server: the first one stands.
  const token = await page.evaluate((c) => window.localStorage.getItem(`aiimp:${c}`), code);
  expect(token).toBeTruthy();
  const again = await page.request.post(`/api/games/${code}/answer`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { choice: "HUMAN" },
  });
  if (again.ok()) {
    const body = (await again.json()) as { answer: { choice: string; duplicate: boolean } };
    expect(body.answer).toMatchObject({ choice: "AI", duplicate: true });
  } else {
    // The question may already have closed (everyone answered); it must not accept the new pick.
    expect(again.status()).toBeGreaterThanOrEqual(400);
  }

  await page.reload();
  await expect(page.getByRole("banner").getByText("Tapper")).toBeVisible();
  const after = page.getByRole("status").filter({ hasText: "Locked in" });
  const reveal = page.getByText(/You said AI|Sharp eyes/);
  await expect(after.or(reveal).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Human\b/ })).toHaveCount(0);
});
