import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

import { adminApi, adminCredentials, createGame, deleteGames, uniqueIp, type GameRef } from "./helpers";

/**
 * axe-core on every screen a person lands on first: home, the phone join screen, the projector
 * lobby, host sign-in, the games list, and a game's Live / Questions / Players / Settings tabs.
 * Fails on serious or critical violations; moderate and minor ones are attached to the report.
 *
 *   E2E_PORT=3101 npx playwright test e2e/a11y.spec.ts --project=desktop
 */
// Not serial: every page is audited even when an earlier one has violations.
test.setTimeout(180_000);

const WAIT = { timeout: 45_000 };
const IP = uniqueIp();
let api: APIRequestContext;
let game: GameRef;
let adminCtx: BrowserContext;

test.beforeAll(async ({ baseURL, browser }) => {
  api = await adminApi(baseURL!, IP);
  game = await createGame(api, { name: `qa a11y ${Date.now()}`, copyDemo: true, perRound: { 1: 1, 2: 1, 3: 1, 4: 1 } });
  // One player, so the lobby, the leaderboard and the Players tab have a row to check.
  await api.post(`/api/games/${game.code}/join`, { data: { name: "Axe", avatar: "reef" } });
  adminCtx = await browser.newContext({ reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": IP } });
  expect((await adminCtx.request.post("/api/admin/login", { data: adminCredentials() })).ok()).toBeTruthy();
});

test.afterAll(async () => {
  await adminCtx?.close();
  await deleteGames(api, [game?.id]);
  await api?.dispose();
});

/**
 * KNOWN BUGS (every audited page fails on a serious axe rule today; remove this when fixed):
 *  - color-contrast: the pink script word (`text-pink` #fb87d0 on white, 2.21:1, needs 3:1 even at
 *    display sizes) in every Heading with `script`, src/components/ui/typography.tsx; secondary text
 *    at `text-ink/55` (#787878, 4.41:1) and lighter (`/45`, `/40`, `/60` link on home) across the
 *    console tabs, join links, table headers, home's /admin link; `text-white/55` and `/80` on the
 *    blue join card (2.88:1 and 4.47:1).
 *  - aria-prohibited-attr: aria-label on a <p> with no role, src/components/stage/lobby-scene.tsx
 *    (`data-in="code"` "Game code …").
 */

type Finding = { id: string; impact: string; help: string; nodes: string[] };
const moderate: Record<string, Finding[]> = {};

async function audit(page: Page, label: string) {
  // Let entrance animations settle (reduced motion makes them short) before reading colours.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  // axe reads colours as rendered, so a fade-in caught half way reports false contrast failures:
  // wait until no finite animation is running and nothing is left mid-fade.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const running = document
            .getAnimations()
            .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity).length;
          const fading = [...document.querySelectorAll<HTMLElement>("[style*='opacity']")].filter((el) => {
            const o = Number(getComputedStyle(el).opacity);
            return o > 0 && o < 1;
          }).length;
          return running + fading;
        }),
      { timeout: 10_000 },
    )
    .toBe(0)
    .catch(() => undefined);
  const results = await new AxeBuilder({ page }).analyze();
  const pick = (levels: string[]): Finding[] =>
    results.violations
      .filter((v) => levels.includes(v.impact ?? ""))
      .map((v) => ({
        id: v.id,
        impact: v.impact ?? "",
        help: v.help,
        nodes: v.nodes.slice(0, 6).map((n) => `${n.target.join(" ")} :: ${n.html.slice(0, 140)} :: ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`),
      }));
  const serious = pick(["serious", "critical"]);
  const rest = pick(["moderate", "minor"]);
  if (rest.length) moderate[label] = rest;
  await test.info().attach(`axe ${label}`, {
    body: JSON.stringify({ serious, moderate: rest, passes: results.passes.length }, null, 2),
    contentType: "application/json",
  });
  // Soft, so one test audits every state it opens before failing.
  expect.soft(serious, `${label}: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
}

test.afterAll(() => {
  // Printed so the run log lists the non-blocking findings.
  console.log(`[a11y] moderate/minor findings: ${JSON.stringify(moderate, null, 2)}`);
});

test("home /", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await page.goto("/");
  await expect(page.getByLabel("Game code")).toBeVisible(WAIT);
  await audit(page, "home");
  await page.goto("/?code=ZZZZ98");
  await expect(page.getByText(/No game with code/)).toBeVisible(WAIT);
  await audit(page, "home with error");
  await page.context().close();
});

test("phone join screen /play/CODE", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await page.goto(`/play/${game.code}`);
  await expect(page.getByLabel("Your name")).toBeVisible(WAIT);
  await audit(page, "play join");
  await page.goto("/play/ZZZZ98");
  await expect(page.getByRole("heading", { name: /No game with that code/i })).toBeVisible(WAIT);
  await audit(page, "play unknown code");
  await page.context().close();
});

test("projector lobby /screen/CODE", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1600, height: 900 } })).newPage();
  await page.goto(`/screen/${game.code}`);
  await expect(page.getByLabel(`Game code ${game.code}`)).toBeVisible(WAIT);
  await audit(page, "stage lobby");
  await page.context().close();
});

test("host sign-in /admin/login", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await page.goto("/admin/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible(WAIT);
  await audit(page, "admin login");
  await page.context().close();
});

test("games list /admin", async () => {
  const page = await adminCtx.newPage();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /Your games/ })).toBeVisible(WAIT);
  await audit(page, "admin games list");
  await page.close();
});

for (const [tab, suffix] of [
  ["Live", ""],
  ["Questions", "/questions"],
  ["Players", "/players"],
  ["Settings", "/settings"],
] as const) {
  test(`game console: ${tab} tab`, async () => {
    const page = await adminCtx.newPage();
    await page.goto(`/admin/games/${game.id}${suffix}`);
    await expect(page.getByRole("navigation", { name: "Game sections" }).getByRole("link", { name: new RegExp(`^${tab}`) })).toHaveAttribute(
      "aria-current",
      "page",
      WAIT,
    );
    await audit(page, `admin ${tab}`);
    await page.close();
  });
}
