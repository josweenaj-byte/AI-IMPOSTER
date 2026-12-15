# AI Imposter Rebuild — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild AI Imposter as a Next.js 16 app on Vercel with Neon Postgres + Neon Realtime, BeachHack S08 design, real admin auth, and full test coverage.

**Architecture:** All writes go through Next.js Route Handlers into Postgres inside transactions (`src/lib/game/engine.ts`). Browsers subscribe to sealed Neon Realtime live queries (`src/lib/game/live.ts`) through one client hook (`useGameLive`), falling back to 2 s polling if Realtime errors. There is no server clock: timers come from `question_ends_at`, and any client calls `/tick`, which advances idempotently.

**Tech Stack:** Next.js 16.5, React 19.2, TypeScript, Tailwind 4, Drizzle 0.45 + pg, @neon/realtime 0.2, jose, bcryptjs, zod 4, sharp, motion, gsap, geist, @dicebear, qrcode, sonner, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-ai-imposter-rebuild-design.md`

## Global Constraints

- Admin credentials: username `admin`, password `11216`, from `ADMIN_USERNAME` / `ADMIN_PASSWORD`, stored only as a bcrypt hash (cost 12).
- Max 30 players per game; load-tested at 60.
- The correct answer (`question.correct_answer`, `question_image.is_ai`, `game.active_correct_slot`) never appears in any non-admin response or live query before reveal.
- Live query columns are snake_case and identical between SSR/poll rows and live rows.
- No `now()` / random functions inside live queries (Realtime requires deterministic SQL).
- Secrets (`NEON_REALTIME_SECRET`, `SESSION_SECRET`, `PLAYER_TOKEN_SECRET`, `DATABASE_URL`) never get a `NEXT_PUBLIC_` prefix; modules that read them start with `import "server-only"` and create clients lazily.
- Vercel request body limit 4.5 MB: the admin uploader downsizes images in the browser (≤1600 px, WebP q0.85) before upload; the server re-encodes with sharp and strips metadata.
- Design tokens (from BeachHack S08 site-v2): ground `#ffffff`, ink `#0a0a0a`, ink-soft `#4b5168`, line `#e3e5ee`, blue `#1a4ff1`, blue-deep `#0431b8`, pink `#fb87d0`, pink-deep `#c2308f`, paper-dim `#f5f6fa`. Fonts: Geist (light, tracking −0.045em on display), Geist Pixel Square (numbers, timers), Great Vibes (one pink script word per heading). Radii 22/40 px panels, full pills. Ease `cubic-bezier(0.16,1,0.3,1)`. No gradients.
- No Marvel avatars; DiceBear `adventurer-neutral` only.
- Game rules default values: timers {1:25, 2:30, 3:35, 4:30} s; points {1:100, 2:150, 3:200, 4:250}; speed bonus max {1:0, 2:0, 3:0, 4:150}; finalistCount 5 (4 or 5 allowed); answer grace 750 ms; autoRevealOnTimeout true; fastAdvanceWhenAllAnswered true; autoAdvanceDelaySec 3 (0–15).

## Review Focus

1. Two clients call `/tick` at the same instant → exactly one reveal, scores applied once.
2. A player answers 0–750 ms after `question_ends_at` → accepted; after 750 ms → rejected; a second answer → the first is kept.
3. A player reloads mid-question or opens the same code on a second device with the same name → rejoin with token keeps their profile; a new device with the same name is refused while the original was seen in the last 30 s.
4. A non-finalist tries to answer in Round 4 → rejected, sees spectator view.
5. Realtime subscription goes to `error` (or never reaches `live` within 5 s) → UI keeps updating via polling and shows a quiet "reconnecting" chip.

Each owning task below carries a test for its line.

---

## File Map

```
src/
  app/
    layout.tsx  globals.css  not-found.tsx  page.tsx (join by code)
    play/[code]/page.tsx            -> <PlayerApp>
    screen/[code]/page.tsx          -> <StageApp>
    admin/login/page.tsx
    admin/(console)/layout.tsx      (session check, shell)
    admin/(console)/page.tsx        (games list + create)
    admin/(console)/games/[id]/{page,questions/page,players/page,settings/page}.tsx
    api/health/route.ts  api/time/route.ts
    api/admin/{login,logout}/route.ts
    api/admin/games/route.ts                 POST create, GET list
    api/admin/games/[id]/route.ts            PATCH settings/name, DELETE
    api/admin/games/[id]/actions/route.ts    POST {action, ...}
    api/admin/games/[id]/questions/route.ts  POST multipart create, PATCH reorder
    api/admin/games/[id]/questions/[qid]/route.ts DELETE
    api/admin/games/[id]/copy-questions/route.ts POST {fromGameId}
    api/admin/games/[id]/live/route.ts       POST {kind} -> sealed query
    api/admin/images/[imageId]/route.ts      GET (admin only thumbnails)
    api/games/[code]/{join,answer,tick,heartbeat,live,state}/route.ts
    api/games/[code]/img/[questionId]/[slot]/route.ts
  lib/
    env.ts  http.ts  rate-limit.ts
    db/schema.ts  db/client.ts
    auth/admin.ts  auth/player.ts
    game/types.ts  game/rules.ts  game/engine.ts  game/live.ts  game/codes.ts
    images/process.ts
  hooks/useGameLive.ts  hooks/useServerClock.ts  hooks/usePlayerSession.ts
  components/ui/*        (Button, Panel, ScriptWord, PixelNumber, Countdown, Avatar, Chip, Field)
  components/protect/*   (ProtectedImage, ScreenGuard)
  components/player/*  components/stage/*  components/admin/*
scripts/seed.ts  scripts/load-test.ts
tests/unit/*  tests/integration/*  e2e/*
drizzle/ (migrations)
```

---

### Task 1: Foundation (lead)

**Files:** scaffold, `package.json`, `drizzle.config.ts`, `src/lib/env.ts`, `src/lib/db/*`, `src/lib/auth/*`, `src/lib/http.ts`, `src/lib/rate-limit.ts`, `scripts/seed.ts`, `.env.example`, `vercel.json` (none needed), `tests/unit/auth.test.ts`

**Interfaces — Produces:**
- `getDb(): NodePgDatabase<typeof schema>` (pooled `pg`, lazy).
- Schema tables (snake_case columns): `admin_user`, `login_attempt`, `game`, `question`, `question_image`, `player`, `player_presence`, `answer` — exact columns in `src/lib/db/schema.ts`.
- `createAdminSession(username): Promise<void>` (sets cookie `ai_admin`, HS256, 12 h, httpOnly, sameSite lax, secure in prod); `getAdmin(): Promise<{username:string}|null>`; `requireAdmin(): Promise<{username}>` throws `HttpError(401)`.
- `signPlayerToken({gameId, playerId}): Promise<string>`; `verifyPlayerToken(token, gameId): Promise<{playerId}|null>`; `playerFromRequest(req, gameId)` reads `Authorization: Bearer`.
- `class HttpError(status, code, message)`; `handle(fn)` wraps route handlers → JSON errors `{error:{code,message}}`; `parseJson(req, zodSchema)`.
- `rateLimit(key, limit, windowSec): Promise<boolean>` (Postgres-backed).

- [ ] Scaffold Next 16 (TS, Tailwind 4, App Router, `src/`), install all deps for every task, remove old `client/` `server/`.
- [ ] Write schema; `drizzle-kit generate` + `migrate` against `main` and `test` branches.
- [ ] Test: `verifyPlayerToken` rejects a token for another game and a tampered token; admin password hash verifies `11216` and rejects `11215`.
- [ ] `npm run seed` creates the admin user and a rehearsal game `DEMO01` with demo questions (generated PNGs) for every round.
- [ ] Commit.

### Task 2: Game rules (pure)

**Files:** `src/lib/game/types.ts`, `src/lib/game/rules.ts`, `tests/unit/rules.test.ts`

**Produces:**
- `type Phase = "LOBBY"|"QUESTION"|"REVEAL"|"LEADERBOARD"|"QUALIFICATION"|"FINALE_PODIUM"`; `type Round = 1|2|3|4`; `type Slot = "A"|"B"|"C"|"D"|"AI"|"HUMAN"`; `GameSettings`; `DEFAULT_SETTINGS`; `normalizeSettings(partial): GameSettings` (clamps: timers 5–120, points ≥10, bonus ≥0, delay 0–15, finalists 4|5).
- `pointsFor({round, correct, responseMs, durationMs, settings}): number` — base + `round(bonusMax * clamp((duration−response)/duration, 0, 1))` when correct, else 0.
- `rankPlayers(players: LeaderboardRow[], {useFinaleScore}): RankedRow[]` — score desc, correct desc, total_response_ms asc (players with 0 answered last), joined_at asc; adds `rank`.
- `shuffleSlots(images: {id, is_ai}[], randomInt): {slots: {slot, imageId}[], correctSlot}` — Fisher–Yates with injected `randomInt` (crypto.randomInt in prod).
- `isAnswerOpen({phase, timerExpired, endsAt, now}): boolean` — grace 750 ms.

- [ ] Tests: R4 correct at 0 ms → 400, at 15 s of 30 s → 325, wrong → 0; tie-breaks in order; shuffle with fixed randomInt is deterministic and `correctSlot` points at the AI image; grace boundaries 750/751 ms (Review Focus 2).
- [ ] Commit.

### Task 3: Engine + API + live queries (backend agent)

**Files:** `src/lib/game/engine.ts`, `src/lib/game/live.ts`, `src/lib/game/codes.ts`, `src/lib/images/process.ts`, all `src/app/api/**`, `tests/integration/engine.test.ts`, `tests/integration/api.test.ts`

**Consumes:** Task 1 + 2.

**Produces (engine, every function one transaction with `SELECT … FOR UPDATE` on the game row):**
`createGame({name, rehearsal})`, `joinGame({code, name, avatar, token?})→{player, token}`, `heartbeat(gameId, playerId)`, `submitAnswer(gameId, playerId, choice)`, `tick(gameId)`, `startRound(gameId, round)`, `startQuestion(gameId, questionId)`, `skipQuestion(gameId)`, `reveal(gameId)`, `showLeaderboard(gameId)`, `qualify(gameId, count?)`, `toggleFinalist(gameId, playerId)`, `showPodium(gameId)`, `returnToLobby(gameId)`, `resetGame(gameId, {keepPlayers})`, `kickPlayer(gameId, playerId)`, `updateSettings(gameId, partial)`, `createQuestion(gameId, input, files)`, `deleteQuestion`, `reorderQuestions`, `copyQuestions(toGameId, fromGameId)`.
Public game columns written by the engine: `phase, current_round, active_question_id, active_type, active_prompt, active_options (jsonb [{slot}]), question_started_at, question_ends_at, question_duration_sec, timer_expired, auto_run, auto_next_at, reveal (jsonb {correctSlot, voteCounts, explanation} | null), progress (jsonb {totals, completed})`, plus private `active_correct_slot`, `active_slot_images (jsonb)`.

**Produces (live.ts):** `publicStateQuery(gameId)`, `leaderboardQuery(gameId)`, `meQuery(gameId, playerId)`, `adminVotesQuery(gameId)`, `adminGameQuery(gameId)`, `adminQuestionsQuery(gameId)`; `seal(kind, ids)`; row types `PublicStateRow`, `LeaderboardRow`, `MeRow`, `VoteRow`. `publicStateQuery` includes `answered_count` and `eligible_count` subqueries and **excludes** all private columns.

**Produces (HTTP):** routes in the File Map. Player routes take `Authorization: Bearer <token>`. `POST /api/games/[code]/live {kind:"public"|"leaderboard"|"me"}` → `SealedLiveQuery` with `Cache-Control: private, no-store`. `GET /api/games/[code]/state` → `{public, leaderboard, me?}` for polling. Image route serves the slot's image only while that question is the active one (phase QUESTION or REVEAL) — `private, max-age=60`, 404 otherwise.

- [ ] Integration tests (against `TEST_DATABASE_URL`): full 4-round game with 3 players; concurrent `tick` ×10 → one reveal, scores once (Review Focus 1); late answer rejected; duplicate answer keeps first; R4 non-finalist rejected (Review Focus 4); same-name new device refused while original seen < 30 s, allowed with token (Review Focus 3); `publicStateQuery` rows and `/state` JSON never contain `correct_answer`, `is_ai`, `active_correct_slot` before reveal; all `/api/admin/**` return 401 without cookie.
- [ ] Commit.

### Task 4: Client data layer (backend agent, same as Task 3)

**Files:** `src/hooks/useGameLive.ts`, `src/hooks/useServerClock.ts`, `src/hooks/usePlayerSession.ts`, `src/components/live/RealtimeRoot.tsx`

**Produces:**
- `<RealtimeRoot url>` (one client per page).
- `useGameLive({code, role:"player"|"stage"|"admin", token?, gameId?})` → `{state: PublicStateRow|null, leaderboard: RankedRow[], me: MeRow|null, votes?: VoteRow[], status: "connecting"|"live"|"polling"|"error", now(): number}`. Subscribes to sealed queries, renews via `refreshQuery`, falls back to polling `/state` every 2 s if not `live` after 5 s or on `error` (Review Focus 5), and calls `/tick` when `now() ≥ question_ends_at + 300` or `≥ auto_next_at` (debounced, once per deadline).
- `useServerClock()` → `now()` corrected by `/api/time` offset.
- `usePlayerSession(code)` → `{token, setToken, clear}`; localStorage key `aiimp:<code>`, or sessionStorage `aiimp:<code>:<slot>` when `?slot=` is present.

- [ ] Test (Vitest + fake timers): fallback switches to polling after 5 s without `live`; tick fires once per deadline.
- [ ] Commit.

### Task 5: Design system + protection (design agent)

**Files:** `src/app/layout.tsx`, `src/app/globals.css`, `src/app/not-found.tsx`, `src/components/ui/*`, `src/components/protect/*`, `public/fonts/GreatVibes-400.woff2`

**Produces:** `Button` (pill + chevron disc; tones `blue|ink|light`; sizes `md|lg`), `Panel` (tones `white|ink|blue|pink`), `ScriptWord`, `Heading` (light Geist + optional script word), `PixelNumber`, `Countdown` (ring + pixel seconds), `Avatar` (DiceBear seed list `AVATAR_IDS: string[12]`), `Chip`, `Field`, `ProtectedImage({src, watermark, alt})` (fetch → blob → canvas; no `<img>`), `ScreenGuard({children, watermark?})` (blocks contextmenu, selectstart, dragstart, copy, cut, print; blurs on `visibilitychange`/`blur`/PrintScreen/Meta+Shift+3/4/5).

- [ ] Test: `ProtectedImage` renders a `<canvas>` and no `<img>`; `ScreenGuard` prevents `contextmenu` default and sets blurred state on `visibilitychange` hidden.
- [ ] Commit.

### Task 6: Player app (UI agent)  ·  Task 7: Stage app (UI agent)  ·  Task 8: Admin console (UI agent)

**Consumes:** Tasks 4 + 5 interfaces only.

- Task 6 `src/app/page.tsx`, `src/app/play/[code]/page.tsx`, `src/components/player/*`: join by code (with `?code=` redirect), profile (name ≤24, avatar), lobby, question (binary: two big buttons; pick: image grid A–D with tap-to-zoom inside ScreenGuard), locked state, reveal (right/wrong + points), leaderboard, qualification (finalist or spectator), finale, podium; reconnecting chip. 375 px first.
- Task 7 `src/app/screen/[code]/page.tsx`, `src/components/stage/*`: 16:9 lobby with QR (`qrcode` SVG, server-rendered) + code + player count, question stage with big pixel countdown and A–D grid, answered counter, reveal with vote bars, leaderboard top 10, qualification cut line, podium with confetti (respect reduced motion).
- Task 8 `src/app/admin/**`, `src/components/admin/*`: login (rate-limited errors), games list/create, live control (round cards with progress, start/stop auto-run, reveal, skip, leaderboard, qualify 4/5, toggle finalist, podium, lobby, reset with confirm), question bank (multipart uploader with client downscale, mark AI, reorder, shuffle, delete, copy from game), players, settings form; links to `/play/CODE` and `/screen/CODE` with copy buttons.

- [ ] Each: Playwright smoke for its screens at 375×812 and 1440×900; no console errors.
- [ ] Commit each.

### Task 9: Test suites (QA agents)

**Files:** `e2e/full-game.spec.ts`, `e2e/routes.spec.ts`, `e2e/security.spec.ts`, `scripts/load-test.ts`, `playwright.config.ts`

- [ ] `full-game`: admin login → create game → seed questions → stage + 3 player contexts play all rounds → podium shows correct 1st/2nd.
- [ ] `routes`: `/?code=BAD` error, `/?code=<valid>` → `/play/<code>`, unknown `/play/XXXX` message, `/admin` → `/admin/login` when signed out, 404 page.
- [ ] `security`: scrape every response during a question for answer leakage; 11 bad logins → 429; forged player token → 401; contextmenu blocked on `/play`.
- [ ] `load-test`: 60 Node clients (join + Realtime subscribe via `ws`) answer within the same second for 3 questions; report p50/p95 delivery latency of question start, zero lost/duplicate answers.
- [ ] Commit.

### Task 10: Review + fix pass (lead)

- [ ] Whole-branch review agent; fix findings; `npm run lint && npm run typecheck && npm test && npm run test:e2e` all green; Lighthouse + axe on `/play`.
- [ ] Commit; deploy preview only with owner's go-ahead.
