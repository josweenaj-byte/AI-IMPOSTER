import { expect, request as playwrightRequest, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

import { adminApi, adminCredentials, createGame, deleteGames, uniqueIp, type GameRef } from "./helpers";

/**
 * Every route in the spec's route table: status codes, redirects and the screen each one lands on,
 * signed in and signed out; back/forward between console tabs; and a crawl of every in-app link.
 *
 *   E2E_PORT=3101 npx playwright test e2e/routes.spec.ts --project=desktop
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const WAIT = { timeout: 45_000 };
const IP = uniqueIp();
const UNKNOWN = "ZZZZ98"; // a valid-looking code no game has
const GHOST_ID = "00000000-0000-4000-8000-00000000abcd";

let api: APIRequestContext;
let anon: APIRequestContext;
let game: GameRef;
const created: string[] = [];

test.beforeAll(async ({ baseURL }) => {
  api = await adminApi(baseURL!, IP);
  anon = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": IP } });
  game = await createGame(api, { name: `qa routes ${Date.now()}`, copyDemo: true, perRound: { 1: 1, 2: 1, 3: 1, 4: 1 } });
  created.push(game.id);
});

test.afterAll(async () => {
  await deleteGames(api, created);
  await api?.dispose();
  await anon?.dispose();
});

async function signedInContext(browser: import("@playwright/test").Browser): Promise<BrowserContext> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": IP } });
  const res = await ctx.request.post("/api/admin/login", { data: adminCredentials() });
  expect(res.ok()).toBeTruthy();
  return ctx;
}

const consolePaths = () => [`/admin/games/${game.id}`, `/admin/games/${game.id}/questions`, `/admin/games/${game.id}/players`, `/admin/games/${game.id}/settings`];

// --- public ----------------------------------------------------------------------------------

test("/ renders the join form", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /Find the imposter image/i })).toBeVisible(WAIT);
  await expect(page.getByLabel("Game code")).toHaveValue("");
});

test("/?code=VALID redirects to /play/VALID (also lower case), and the join screen shows", async ({ page }) => {
  const res = await anon.get(`/?code=${game.code.toLowerCase()}`, { maxRedirects: 0 });
  expect([303, 307, 308]).toContain(res.status());
  expect(res.headers()["location"]).toMatch(new RegExp(`/play/${game.code}$`));
  await page.goto(`/?code=${game.code}`);
  await expect(page).toHaveURL(new RegExp(`/play/${game.code}$`), WAIT);
  await expect(page.getByRole("heading", { name: /Make your player/i })).toBeVisible(WAIT);
});

test("/?code=BAD shows the error with the code kept in the box", async ({ page }) => {
  const res = await page.goto(`/?code=${UNKNOWN.toLowerCase()}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByText(`No game with code ${UNKNOWN}`)).toBeVisible(WAIT);
  await expect(page.getByLabel("Game code")).toHaveValue(UNKNOWN);

  await page.goto("/?code=%21%21");
  await expect(page.getByText(/doesn't look like a game code/)).toBeVisible(WAIT);
  await page.goto("/?code=");
  await expect(page.getByText(/Type the code from the big screen/)).toBeVisible(WAIT);
});

test("the home form submits to /?code= and lands on the game", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Game code").fill(game.code.toLowerCase());
  await page.getByRole("button", { name: /^Join/ }).click();
  await expect(page).toHaveURL(new RegExp(`/play/${game.code}$`), WAIT);
});

test("/play/UNKNOWN goes back to the join card with the error and the code kept", async ({ page }) => {
  await page.goto(`/play/${UNKNOWN.toLowerCase()}`);
  await expect(page).toHaveURL(new RegExp(`/\\?code=${UNKNOWN}$`), WAIT);
  await expect(page.getByText(new RegExp(`No game with code ${UNKNOWN}`))).toBeVisible(WAIT);
  await expect(page.getByLabel("Game code")).toHaveValue(UNKNOWN);
  // Not even a code: the same card, asking for one.
  await page.goto("/play/not-a-code!");
  await expect(page.getByLabel("Game code")).toBeVisible(WAIT);
});

test("/screen/UNKNOWN is a 404 with the no-game state", async ({ page }) => {
  const res = await page.goto(`/screen/${UNKNOWN}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /No game at this code/i })).toBeVisible(WAIT);
  const ok = await page.goto(`/screen/${game.code}`);
  expect(ok?.status()).toBe(200);
  await expect(page.getByLabel(`Game code ${game.code}`)).toBeVisible(WAIT);
});

test("an unknown path is the branded 404", async ({ page }) => {
  for (const path of ["/nope", "/play", "/screen", "/admin/nope/deeper"]) {
    const res = await page.goto(path);
    // /admin/* is behind the proxy: signed out it goes to the login page instead.
    if (path.startsWith("/admin")) {
      await expect(page).toHaveURL(/\/admin\/login/);
      continue;
    }
    expect(res?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: /This page is missing/i })).toBeVisible(WAIT);
    await expect(page.getByRole("link", { name: /Back to the start/ })).toHaveAttribute("href", "/");
  }
  expect((await anon.get("/api/nope")).status()).toBe(404);
});

test("/dev/ui status is recorded (404 only in production builds)", async () => {
  const res = await anon.get("/dev/ui");
  test.info().annotations.push({ type: "status", description: `/dev/ui -> ${res.status()} (NODE_ENV of the server under test)` });
  expect([200, 404]).toContain(res.status());
});

// --- admin, signed out -----------------------------------------------------------------------

test("signed out: /admin and every console page redirect to /admin/login (with next=)", async ({ page }) => {
  const r = await anon.get("/admin", { maxRedirects: 0 });
  expect(r.status()).toBe(307);
  expect(r.headers()["location"]).toMatch(/\/admin\/login$/);
  for (const path of consolePaths()) {
    const res = await anon.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers()["location"]).toContain(`/admin/login?next=${encodeURIComponent(path)}`);
  }
  await page.goto(consolePaths()[3]);
  await expect(page).toHaveURL(/\/admin\/login\?next=/, WAIT);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible(WAIT);
  expect((await anon.get("/admin/login", { maxRedirects: 0 })).status()).toBe(200);
});

test("signing in from a deep link returns to that page; a foreign next= is ignored", async ({ browser }) => {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": IP } });
  const page = await ctx.newPage();
  const { username, password } = adminCredentials();
  const target = `/admin/games/${game.id}/settings`;
  await page.goto(target);
  await page.getByLabel("Username").fill(username);
  // The last digit signs in on its own; no button press.
  await page.getByLabel("Password", { exact: true }).fill(password);
  await expect(page).toHaveURL(new RegExp(`${target}$`), WAIT);

  // Signed in, a hostile next= falls back to the console.
  for (const next of ["//evil.example.com", "https://evil.example.com/admin", "/play/ABC", "/admin/login"]) {
    const res = await ctx.request.get(`/admin/login?next=${encodeURIComponent(next)}`, { maxRedirects: 0 });
    expect([303, 307, 308], next).toContain(res.status());
    expect(res.headers()["location"], next).toMatch(/^\/admin$|^http:\/\/localhost:\d+\/admin$/);
  }
  await ctx.close();
});

// --- admin, signed in ------------------------------------------------------------------------

test("signed in: /admin, each console tab and /admin/login behave", async ({ browser }) => {
  const ctx = await signedInContext(browser);
  const page = await ctx.newPage();

  let res = await page.goto("/admin");
  expect(res?.status()).toBe(200);
  // The console runs one game: /admin opens it.
  await expect(page).toHaveURL(/\/admin\/games\/[0-9a-f-]{36}$/, WAIT);
  await expect(page.getByRole("navigation", { name: "Game sections" })).toBeVisible(WAIT);

  for (const [path, tab] of [
    [consolePaths()[0], "Live"],
    [consolePaths()[1], "Questions"],
    [consolePaths()[2], "Players"],
    [consolePaths()[3], "Settings"],
  ] as const) {
    res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: game.name })).toBeVisible(WAIT);
    await expect(page.getByRole("navigation", { name: "Game sections" }).getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
  }

  const login = await ctx.request.get("/admin/login", { maxRedirects: 0 });
  expect(login.status()).toBe(307);
  expect(login.headers()["location"]).toMatch(/\/admin$/);
  await page.goto("/admin/login");
  await expect(page).toHaveURL(/\/admin\/games\/[0-9a-f-]{36}$/, WAIT);

  // Unknown or malformed game ids are 404s inside the console.
  expect((await page.goto(`/admin/games/${GHOST_ID}`))?.status()).toBe(404);
  expect((await page.goto(`/admin/games/not-a-uuid/settings`))?.status()).toBe(404);
  await ctx.close();
});

test("back/forward between console tabs keeps the right tab and content", async ({ browser }) => {
  const ctx = await signedInContext(browser);
  const page = await ctx.newPage();
  const nav = page.getByRole("navigation", { name: "Game sections" });
  const current = () => nav.locator('[aria-current="page"]');

  await page.goto(consolePaths()[0]);
  await expect(current()).toHaveText(/Live/, WAIT);
  for (const tab of ["Questions", "Players", "Settings"]) {
    await nav.getByRole("link", { name: new RegExp(`^${tab}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/${tab.toLowerCase()}$`), WAIT);
    await expect(current()).toHaveText(new RegExp(tab), WAIT);
  }
  const expectTab = async (url: RegExp, tab: string) => {
    await expect(page).toHaveURL(url, WAIT);
    await expect(current()).toHaveText(new RegExp(tab), WAIT);
    await expect(page.getByRole("heading", { level: 1, name: game.name })).toBeVisible(WAIT);
  };
  await page.goBack();
  await expectTab(/\/players$/, "Players");
  await expect(page.getByRole("heading", { name: /player/i }).first()).toBeVisible(WAIT);
  await page.goBack();
  await expectTab(/\/questions$/, "Questions");
  await page.goBack();
  await expectTab(new RegExp(`/admin/games/${game.id}$`), "Live");
  await expect(page.getByRole("button", { name: /Start round/ }).first()).toBeVisible(WAIT);
  await page.goForward();
  await expectTab(/\/questions$/, "Questions");
  await page.goForward();
  await expectTab(/\/players$/, "Players");
  await page.goForward();
  await expectTab(/\/settings$/, "Settings");
  await expect(page.getByRole("button", { name: /Delete this game/ })).toBeVisible(WAIT);
  await ctx.close();
});

// --- links -----------------------------------------------------------------------------------

async function anchors(page: Page): Promise<string[]> {
  const hrefs = await page.locator("a[href]").evaluateAll((els) => els.map((a) => (a as HTMLAnchorElement).href));
  return [...new Set(hrefs)];
}

test("every in-app link on every page resolves (no 404s)", async ({ browser, baseURL }) => {
  const ctx = await signedInContext(browser);
  const page = await ctx.newPage();
  const origin = new URL(baseURL!).origin;
  const pages = ["/", `/play/${game.code}`, `/screen/${game.code}`, `/play/${UNKNOWN}`, `/screen/${UNKNOWN}`, "/nope", "/admin", ...consolePaths()];
  const checked = new Map<string, number>();
  const broken: string[] = [];
  for (const path of pages) {
    await page.goto(path);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    for (const href of await anchors(page)) {
      const url = new URL(href);
      if (url.origin !== origin) continue;
      const key = url.pathname + url.search;
      if (!checked.has(key)) {
        // Follow redirects (e.g. /?code=X -> /play/X); signed-in cookies come with ctx.request.
        const res = await ctx.request.get(key);
        checked.set(key, res.status());
      }
      if ((checked.get(key) ?? 0) >= 400) broken.push(`${path} -> ${key} (${checked.get(key)})`);
    }
  }
  // The signed-out login page too.
  const out = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": IP } });
  const loginPage = await out.newPage();
  await loginPage.goto("/admin/login");
  for (const href of await anchors(loginPage)) {
    const url = new URL(href);
    if (url.origin !== origin) continue;
    const res = await out.request.get(url.pathname + url.search);
    checked.set(url.pathname + url.search, res.status());
    if (res.status() >= 400) broken.push(`/admin/login -> ${url.pathname} (${res.status()})`);
  }
  await out.close();
  test.info().annotations.push({ type: "links", description: [...checked.entries()].map(([k, v]) => `${v} ${k}`).join(", ") });
  expect(checked.size).toBeGreaterThan(5);
  expect(broken, broken.join("\n")).toEqual([]);
  await ctx.close();
});
