# AI Imposter — rebuild design

Date: 16 Dec 2026 · Status: awaiting owner approval

## Intent

AI Imposter is the live "spot the AI image" quiz for BeachHack'27. One host runs it from an admin
console, a projector shows the stage, and up to **30 players** play on their phones. The current
version (Express + Socket.IO + webpack React, JSON files on disk, Render) works but is fragile:
plain-text admin password committed to a public repo, data wiped on every Render restart, obscure
URLs instead of real auth, and a pixel-arcade look unrelated to the BeachHack brand.

The rebuild moves it onto the house stack, deploys on **Vercel only**, uses **Neon Postgres with
Neon Realtime** for live updates, and takes its visual language from the BeachHack S08 site
(`~/Desktop/beachhack-s08-site-v2`).

## Goals

- Same game, done properly: 4 rounds, timers, scoring, qualification, finale, podium.
- Every phone and the projector see each question, reveal and leaderboard within ~200 ms.
- Nothing is lost if a function restarts or a phone reloads: Postgres is the only source of truth.
- Real admin login: username `admin`, password `11216` (stored as a bcrypt hash, set by env).
- Clean, predictable routes and link flow, with proper 404s and redirects.
- BeachHack S08 look on every screen, phone-first for players, 16:9 for the projector.
- Images are hard to copy or screenshot casually (see "Image protection").
- Tested: unit, integration, end-to-end, load (60 simulated players = 2x headroom), security, a11y.

## Non-goals

- Thousands of players, multi-region, horizontal scaling. Max is 30.
- Player accounts or sign-up. Players are anonymous per game.
- Truly preventing OS screenshots. No website can; we deter instead.

## Anti-goals (a failure even if it works)

- The correct answer reaching any player or projector before the reveal, in any payload.
- A player able to act as someone else, or answer after time is up.
- A second always-on server or a paid third-party realtime service.
- The old pixel-arcade look or the Marvel avatars surviving into the new build.

## Approaches considered

1. **Vercel + Neon Realtime (chosen by owner).** Writes go through Next.js Route Handlers into
   Postgres. Phones subscribe to sealed live SQL queries, and Neon pushes row changes over its own
   WebSocket. No extra server, everything on the house stack. Trade-off: Realtime is in beta.
   Mitigation: if a subscription errors, the client falls back to polling a state endpoint every
   2 s until Realtime recovers, so the game never freezes.
2. Next.js custom server + Socket.IO on Render. Instant and proven, but needs a second host.
   Rejected by owner.
3. Vercel + phones polling every second. Simple, but up to 1 s of uneven delay, which is unfair
   with Round 4's speed bonus. Kept only as the fallback inside approach 1.

## Stack

| Layer | Choice |
|---|---|
| App | Next.js 16 App Router, React 19.2, TypeScript, Tailwind 4 |
| Database | Neon Postgres 18, new project `ai-imposter`, region `aws-us-east-1` |
| Realtime | Neon Realtime (`@neon/realtime`, `@neon/realtime-react`, `@neon/realtime-drizzle`) |
| ORM | **Drizzle** (Neon Realtime has a first-class Drizzle adapter; Prisma would need raw SQL for every live query). Builder's call, flagged to owner |
| Auth | `jose` JWT in an httpOnly cookie for admin; signed player tokens per game |
| Validation | `zod` on every route handler input |
| Images | `sharp` re-encodes uploads to WebP ≤1600 px and strips all metadata; bytes stored in Postgres (`bytea`, ~40 images, no extra service) |
| Motion | `motion` for UI transitions, GSAP for the projector's big moments; reduced-motion fallbacks |
| UI bits | `lucide-react`, `sonner` toasts, `clsx` + `tailwind-merge` |
| Tests | Vitest (unit + integration on a Neon test branch), Playwright (e2e), a Node load script, axe-core |
| Hosting | Vercel (app), Neon (data + realtime) |

## Routes

Public:
- `/` — enter a game code. `/?code=XXXXXX` (from the QR) redirects straight to `/play/XXXXXX`.
- `/play/[code]` — player: create profile → lobby → questions → reveals → leaderboard →
  qualification → finale (play or spectate) → podium. Unknown or finished code shows a clear message.
- `/screen/[code]` — projector. Shows the QR and code in the lobby, then the stage.
- `not-found` — branded 404.

Admin (protected by `proxy.ts` redirect for UX, and re-checked in every handler):
- `/admin/login`
- `/admin` — list of games, create game (name, live or rehearsal)
- `/admin/games/[id]` — live control: run rounds, reveal, skip, leaderboard, qualify, podium
- `/admin/games/[id]/questions` — question bank: upload, mark the AI image, reorder, shuffle
- `/admin/games/[id]/players` — kick, toggle finalist
- `/admin/games/[id]/settings` — timers, points, speed bonus, finalist count, auto-advance

API (Route Handlers, all zod-validated, all admin ones require the session):
- `POST /api/admin/login`, `POST /api/admin/logout`
- `POST /api/admin/games`, `PATCH /api/admin/games/[id]`, game actions under
  `POST /api/admin/games/[id]/actions` (`start_round`, `reveal`, `skip`, `show_leaderboard`,
  `qualify`, `toggle_finalist`, `podium`, `lobby`, `reset`, `kick`)
- question CRUD + `POST /api/admin/uploads`
- `POST /api/games/[code]/join`, `POST /api/games/[code]/answer`, `POST /api/games/[code]/tick`
- `POST /api/games/[code]/live/*` — seal and renew live queries (public state, leaderboard, me)
- `GET /api/img/[token]` — short-lived signed image URLs
- `GET /api/health`

"Live" vs "test" arenas become just games; a rehearsal is a game with the `rehearsal` flag.
Questions can be copied from one game to another.

## Data model (sketch)

- `admin_user` (id, username, password_hash)
- `game` (id, code, name, rehearsal, phase, current_round, active_question_id, question_started_at,
  question_ends_at, timer_expired, auto_run, auto_next_at, auto_finish_phase, settings jsonb,
  reveal jsonb — the revealed slot, vote counts and explanation, written only at reveal)
- `question` (id, game_id, round, type `binary|pick_ai`, position, prompt, explanation,
  correct_answer) — **never in any live query**
- `question_image` (id, question_id, is_ai, bytes, width, height) — `is_ai` never leaves the server
- `active_option` (game_id, slot, image_id) — the shuffled slots for the running question, no `is_ai`
- `player` (id, game_id, name, avatar, token_hash, score, finale_score, correct_count,
  total_answered, streak, total_response_ms, qualified, connected_at, joined_at)
- `answer` (question_id, player_id, choice, answered_at, response_ms, is_correct, points)

Live queries (all sealed server-side for one game):
1. **Public state** — `game` safe columns + `active_option` + answered count. Projector and phones.
2. **Leaderboard** — players ordered by score, correct count, response time, joined.
3. **Me** — one player's row and their answer to the active question (sealed only after the
   player token checks out).
4. **Admin** — everything, including the correct slot and live vote split (admin session only).

## Game logic

Same rules as today, now enforced in Postgres transactions:
- Rounds: R1 AI-or-human (25 s, 100), R2 pick 1 of 2 (30 s, 150), R3 pick 1 of 4 (35 s, 200),
  qualification (top 4 or 5), R4 finale for finalists only (30 s, 250 + up to 150 speed bonus).
- Slots reshuffled with `crypto.randomInt` every time a question starts.
- First answer locks; response time measured on the server; 750 ms grace after `ends_at`.
- Ties: score → correct answers → total response time → join time.
- **No server clock on Vercel.** Timers come from `question_ends_at`. When time is up, any client
  (projector, admin, or a phone) calls `/tick`; the server checks the time itself and advances
  with a conditional `UPDATE ... WHERE phase = 'QUESTION' AND question_ends_at <= now()`, so the
  first call wins and duplicates do nothing. The last answer also triggers the advance when
  "fast advance when everyone answered" is on.
- Rejoining: a player's signed token is kept in the browser per game. Same name from a new device
  can't take over someone's profile (fixes the old name-reclaim hole).

## Image protection (deterrents, stated honestly)

- Images served only via `/api/img/[token]`, tokens signed and valid ~2 minutes, bound to the game.
- Images drawn into a `<canvas>`, not `<img>`: no "save image", no drag, no long-press menu.
- Right-click, text selection, drag, copy and print are disabled on game screens.
- The player's name is tiled faintly over images on their phone, so any leak is traceable.
- The screen blurs when the tab or window loses focus, and on PrintScreen / Cmd+Shift+3/4/5 where
  the browser reports the key.
- Uploads are stripped of EXIF / C2PA metadata, which could otherwise reveal which image is AI.
- What it cannot stop: a phone's own screenshot button, or a camera pointed at the screen.

## Design

From BeachHack S08 site-v2:
- White ground, ink `#0a0a0a`, blue `#1a4ff1`, pink `#fb87d0` (accent and script only).
- Geist (light weights, tight tracking) for words, Geist Pixel Square for numbers and timers,
  Great Vibes in pink for the one script word per heading ("Spot the *imposter*").
- Rounded black and blue panels (22–40 px radius), pill buttons with a round chevron disc.
- Original avatars (no Marvel): a set of BeachHack-styled characters generated with DiceBear
  `adventurer-neutral`, as the site already uses.
- Projector: 16:9, huge pixel countdown, image grid with A/B/C/D, reveal with vote bars, podium.
- Motion to the house bar: expo/quint ease-outs, transform/opacity only, reduced-motion fallback.

## Testing

- **Unit (Vitest):** scoring, speed bonus, ties, shuffle fairness, phase transitions, payload
  projections (assert the correct answer is absent before reveal).
- **Integration:** route handlers against a throwaway Neon branch; auth on every admin route;
  answer after time rejected; duplicate `/tick` is harmless.
- **E2E (Playwright):** admin logs in, creates a game, uploads questions; projector + 3 phones play
  all 4 rounds; link flow (`/?code=` → `/play/…`, bad code, 404, logged-out admin redirect).
- **Load:** 60 simulated players subscribing and answering at the same second; check latency and
  that every answer lands once.
- **Security:** payload scan for leaked answers, rate-limited login, token forgery attempts.
- **Quality:** axe accessibility pass, Lighthouse on the player page, phone/tablet/desktop screenshots.

## Build split (for the plan)

1. Foundation: Next.js app, Neon project + Realtime, Drizzle schema, migrations, seed, auth.
2. Game engine + API + live queries (depends on 1).
3. UI, in parallel once 2's contracts exist: player screens · projector · admin console.
4. Image protection layer.
5. Test suites, then a fix pass and review.

## Left to the builder

Exact component breakdown, copy, animation choreography, and the avatar set, within the rules above.

## Repo

Built in this repo (`designheist`, cloned from `josweenaj-byte/AI-IMPOSTER`) on a new branch
`rebuild/nextjs-neon`, replacing `client/` and `server/`. Nothing is pushed to the original repo
without the owner's say-so.
