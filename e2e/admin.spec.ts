import { deflateSync } from "node:zlib";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Host console smoke, through the UI only: signed-out redirect, wrong password, sign in, create a
 * rehearsal game, upload a round 1 question, start the round, reveal, a stale press refused, delete
 * the game.
 *
 *   E2E_PORT=3101 npx playwright test e2e/admin.spec.ts --project=desktop
 *
 * Credentials come from the environment (.env.test is loaded by playwright.config.ts).
 */
test.describe.configure({ mode: "serial" });

const ADMIN = { username: process.env.ADMIN_USERNAME ?? "", password: process.env.ADMIN_PASSWORD ?? "" };
const GAME_NAME = `e2e admin ${Date.now()}`;

let page: Page;
let api: APIRequestContext;
let gameId = "";
let deleting = false;
let racing = false;
const errors: string[] = [];

/** A small solid-colour PNG, so the browser-side downscale has a real image to decode. */
function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test.beforeAll(async ({ browser, playwright }, info) => {
  expect(ADMIN.username && ADMIN.password, "ADMIN_USERNAME and ADMIN_PASSWORD must be set (see .env.test)").toBeTruthy();
  page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // The wrong-password step answers 401 on purpose; the browser logs that as a failed resource.
    if (m.type() !== "error" || /status of 401/.test(m.text())) return;
    // Between the delete and the redirect, the live hook's timer tick can still hit the gone game.
    if (deleting && /status of 404/.test(m.text()) && m.location().url.includes("/tick")) return;
    // The race step expects the server to refuse the late press with a 409.
    if (racing && /status of 409/.test(m.text()) && m.location().url.endsWith("/actions")) return;
    errors.push(`${m.text()} (${m.location().url})`);
  });
  api = await playwright.request.newContext({ baseURL: info.project.use.baseURL });
});

test.afterAll(async () => {
  // Safety net: if a step failed before the UI delete, remove the game through the API.
  if (gameId) {
    await api.post("/api/admin/login", { data: ADMIN });
    await api.delete(`/api/admin/games/${gameId}`);
  }
  await api.dispose();
  await page.close();
});

test("signed out, /admin redirects to the login page", async () => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("a wrong password shows an inline error", async () => {
  await page.getByLabel("Username").fill(ADMIN.username);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong username or password." })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});

test("signs in and lands on the games list", async () => {
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: /Your games/ })).toBeVisible();
});

test("creates a rehearsal game", async () => {
  await page.getByLabel("Name").fill(GAME_NAME);
  await page.getByRole("switch", { name: /Rehearsal/ }).click();
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/admin\/games\/[0-9a-f-]{36}\/questions/);
  gameId = page.url().match(/games\/([0-9a-f-]{36})/)?.[1] ?? "";
  expect(gameId).not.toBe("");
  await expect(page.getByRole("heading", { level: 1, name: GAME_NAME })).toBeVisible();
});

test("uploads a round 1 question", async () => {
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "e2e-ai.png",
    mimeType: "image/png",
    buffer: png(320, 200, [236, 72, 153]),
  });
  await expect(page.getByText(/320×200/)).toBeVisible();
  const add = page.getByRole("button", { name: /Add to round 1/ });
  await expect(add).toBeDisabled();
  await page.getByRole("radio", { name: "AI-made" }).click();
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.getByText("Question added to round 1")).toBeVisible();
  await expect(page.getByText("1 question", { exact: true })).toBeVisible();
});

test("starts round 1 and reveals the answer", async () => {
  await page.getByRole("link", { name: "Live", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/games/${gameId}$`));
  await page.getByRole("button", { name: "Start round" }).first().click();
  const reveal = page.getByRole("button", { name: /^Reveal/ });
  await expect(reveal).toBeEnabled();
  await expect(page.getByText("Round 1 · AI or human · Question 1/1")).toBeVisible();
  await reveal.click();
  await expect(page.getByText("Answer revealed. Scores are in.")).toBeVisible();
});

test("a press that races the game moving on is refused, not applied to the next screen", async () => {
  // Reveal is up. Hold the console's N press until the API has already moved the game on, the way
  // auto-run can: the press still carries "REVEAL", so the server must refuse it as stale.
  expect((await api.post("/api/admin/login", { data: ADMIN })).ok()).toBeTruthy();
  const actions = `**/api/admin/games/${gameId}/actions`;
  let raced = false;
  racing = true;
  await page.route(actions, async (route) => {
    if (!raced) {
      raced = true;
      const moved = await api.post(`/api/admin/games/${gameId}/actions`, { data: { action: "show_leaderboard" } });
      expect(moved.ok(), "API moved the game on").toBeTruthy();
    }
    await route.continue();
  });
  const sent = page.waitForResponse((r) => r.url().endsWith(`/api/admin/games/${gameId}/actions`) && r.request().method() === "POST");
  await page.keyboard.press("n");
  const res = await sent;
  expect(res.status()).toBe(409);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STALE_STATE");
  await expect(page.getByText("The game moved on. Check the screen and try again.")).toBeVisible();
  await page.unroute(actions);
  racing = false;

  // The game stays where the API put it: nothing was skipped or advanced by the late press.
  const { game } = (await (await api.get(`/api/admin/games/${gameId}`)).json()) as { game: { phase: string } };
  expect(game.phase).toBe("LEADERBOARD");
});

test("deletes the game", async () => {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: /Delete this game/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  deleting = true;
  await dialog.getByRole("button", { name: "Delete game" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("link", { name: GAME_NAME })).toHaveCount(0);
  gameId = "";
  expect(errors, errors.join("\n")).toEqual([]);
});
