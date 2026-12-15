import { devices, expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { act, adminApi, createGame, deleteGames, listQuestions, uniqueIp, type GameRef } from "./helpers";

/**
 * Image protection on a phone (Pixel 7) and on the stage: question images are canvases (never
 * <img>), the casual copy paths are blocked, text can't be selected, and the screen pauses when the
 * page is hidden.
 *
 *   E2E_PORT=3101 npx playwright test e2e/protection.phone.spec.ts --project=phone
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const WAIT = { timeout: 45_000 };
const IP = uniqueIp();
let api: APIRequestContext;
let game: GameRef;
let page: Page;

test.use({ extraHTTPHeaders: { "x-forwarded-for": IP } });

test.beforeAll(async ({ baseURL }) => {
  api = await adminApi(baseURL!, IP);
  game = await createGame(api, {
    name: `qa protection ${Date.now()}`,
    copyDemo: true,
    perRound: { 1: 0, 2: 0, 3: 1, 4: 0 },
    // Mirror the pictures to phones, so the phone has question images to protect.
    settings: { mirrorImagesToPlayers: true, roundTimers: { "3": 120 }, fastAdvanceWhenAllAnswered: false },
  });
});

test.afterAll(async () => {
  await page?.context().close();
  await deleteGames(api, [game?.id]);
  await api?.dispose();
});

/** Fires a cancelable event at `selector` and reports whether something called preventDefault. */
function prevented(p: Page, selector: string, type: string) {
  return p.locator(selector).first().evaluate((el, t) => {
    const init = { bubbles: true, cancelable: true, composed: true };
    const ev = t === "contextmenu" ? new MouseEvent(t, init) : t === "dragstart" ? new DragEvent(t, init) : t === "copy" ? new ClipboardEvent(t, init) : new Event(t, init);
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, type);
}

test("phone: question pictures are drawn on canvases, never <img>", async ({ browser }) => {
  const pixel: Partial<(typeof devices)["Pixel 7"]> = { ...devices["Pixel 7"] };
  delete pixel.defaultBrowserType;
  const ctx = await browser.newContext({ ...pixel, extraHTTPHeaders: { "x-forwarded-for": IP } });
  page = await ctx.newPage();
  const imageResponses: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes(`/api/games/${game.code}/img/`)) imageResponses.push(`${r.status()} ${r.request().resourceType()}`);
  });
  await page.goto(`/play/${game.code}`);
  await page.getByLabel("Your name").fill("Guarded");
  await page.getByRole("button", { name: /Join the game/ }).click();
  await expect(page.getByRole("heading", { name: /You're in the game/i })).toBeVisible(WAIT);

  const [q] = await listQuestions(api, game.id);
  await act(api, game.id, { action: "start_question", questionId: q.id });

  for (const slot of ["A", "B", "C", "D"]) await expect(page.getByRole("img", { name: new RegExp(`Picture ${slot}`) }).first()).toBeVisible(WAIT);
  await expect.poll(() => page.locator("canvas").count(), WAIT).toBeGreaterThanOrEqual(4);
  // Drawn: every canvas has real pixels behind it.
  await expect.poll(() => page.locator("canvas").evaluateAll((cs) => cs.filter((c) => (c as HTMLCanvasElement).width > 0).length), WAIT).toBeGreaterThanOrEqual(4);
  // No image element anywhere for question pictures (nor blob: URLs in the DOM).
  const imgs = await page.locator("img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  expect(imgs.filter((s) => s.includes("/img/") || s.startsWith("blob:")), imgs.join(", ")).toEqual([]);
  expect(await page.content()).not.toContain(`/api/games/${game.code}/img/`);
  // The bytes came in over fetch (not an <img> load).
  expect(imageResponses.length).toBeGreaterThanOrEqual(4);
  expect(imageResponses.every((r) => r.startsWith("200 fetch"))).toBeTruthy();
});

test("phone: contextmenu, copy, drag and selection are blocked; text can't be selected", async () => {
  for (const type of ["contextmenu", "copy", "cut", "dragstart", "selectstart"]) {
    expect(await prevented(page, "canvas", type), `${type} on a picture`).toBe(true);
    expect(await prevented(page, "h1", type), `${type} on the prompt`).toBe(true);
  }
  const style = await page.locator("h1").first().evaluate((el) => {
    const s = getComputedStyle(el);
    return { userSelect: s.userSelect || s.getPropertyValue("-webkit-user-select"), callout: s.getPropertyValue("-webkit-touch-callout") };
  });
  expect(style.userSelect).toBe("none");
  // A long press on a picture lands on a box with no image to save.
  expect(await page.locator("canvas").first().evaluate((c) => getComputedStyle(c).pointerEvents)).toBe("none");
  // The player's name is tiled faintly over the game (a leak is traceable).
  const marks = await page.locator("[data-screen-guard] div[aria-hidden]").evaluateAll((els) =>
    els.map((e) => getComputedStyle(e).backgroundImage).filter((b) => b.includes("svg")),
  );
  expect(marks.some((b) => decodeURIComponent(b).includes("Guarded"))).toBeTruthy();
});

test("phone: the game pauses (blurred, 'Paused') when the page is hidden, and a tap brings it back", async () => {
  const setVisibility = (state: "hidden" | "visible") =>
    page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);

  await setVisibility("hidden");
  const overlay = page.getByRole("alert").filter({ hasText: /Paused/ });
  await expect(overlay).toBeVisible(WAIT);
  await expect(page.locator("[data-screen-guard]")).toHaveAttribute("data-paused", "");
  // The game itself is inert and hidden from assistive tech while paused.
  await expect(page.locator("[data-screen-guard] > div[inert]")).toHaveCount(1);

  await setVisibility("visible");
  await overlay.click();
  await expect(overlay).toHaveCount(0, WAIT);
  await expect(page.locator("[data-screen-guard]")).not.toHaveAttribute("data-paused", "");
});

test("stage: right-click, copy, cut, drag and selection are blocked on the projector", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": IP } });
  const stage = await ctx.newPage();
  await stage.goto(`/screen/${game.code}`);
  await expect.poll(() => stage.locator("[data-stage-canvas] canvas").count(), WAIT).toBe(4);
  for (const type of ["contextmenu", "copy", "cut", "dragstart", "selectstart"]) {
    expect(await prevented(stage, "[data-stage-canvas] canvas", type), `${type} on a stage picture`).toBe(true);
    expect(await prevented(stage, "body", type), `${type} on the stage page`).toBe(true);
  }
  expect(await stage.locator("img").evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).src.includes("/img/")).length)).toBe(0);
  await act(api, game.id, { action: "lobby" });
  await ctx.close();
});
