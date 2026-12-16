# AI Imposter — Design Heist

A live "spot the AI image" quiz for any number of players. Players answer on their phones, a projector
shows the pictures and the scores, and a host runs the game from an admin console.

- **Next.js 16** (App Router, Route Handlers, `src/proxy.ts`) deployed on **Vercel**
- **Neon Postgres** with **Neon Realtime** live queries (no socket server); clients fall back to
  polling `/state` every 2 s if Realtime isn't live
- **Drizzle** schema and migrations, **zod** validation, **jose** JWTs, **bcrypt** admin password
- **Tailwind 4**, Geist / Geist Pixel / Great Vibes, motion + GSAP, sharp for images
- Tests: **Vitest** (unit + integration on a Neon test branch), **Playwright** (e2e, security,
  accessibility with axe), a 60-player load test over real Realtime connections

Design: `docs/superpowers/specs/2026-12-16-ai-imposter-rebuild-design.md`.
Plan: `docs/superpowers/plans/2026-12-16-ai-imposter-rebuild.md`.

## Routes

| Who | Route | What |
|---|---|---|
| Players | `/` (`/?code=ABC123`) | Enter the game code |
| Players | `/play/[code]` | Join, then the whole game on the phone |
| Projector | `/screen/[code]` | QR + code, questions, reveal, standings, podium |
| Host | `/admin/login` → `/admin` | Games list, create / copy / delete |
| Host | `/admin/games/[id]` (+ `/questions`, `/players`, `/settings`) | Live control room, question bank, players, rules |
| API | `/api/games/[code]/…` | `join`, `answer`, `tick`, `heartbeat`, `live`, `state`, `img/[questionId]/[slot]` |
| API | `/api/admin/…` | Login/logout, games, actions, questions, images (admin cookie required) |
| Ops | `/api/health`, `/api/time` | DB check, server clock |

## How the game stays correct

- Every write is a Route Handler. Game-changing actions lock the game row in one transaction.
  Answers are a single SQL statement (30 phones answer in parallel), keep the first answer, and
  close 750 ms after the timer by the database clock.
- No server timer: whoever is watching calls `/tick` when a deadline passes; the server advances
  once. Only the projector and the console drive auto-run, never the phones.
- Host actions carry the state the host was looking at; if the game moved on, the server answers
  `STALE_STATE` instead of skipping a question.
- The correct answer never leaves the server before the reveal: the public live query reads only
  public columns, and the image route serves a picture only while its question is running. Images
  of one question share one size and encoder setting, with all metadata stripped.
- Image protection on phones and the projector: pictures are drawn on a canvas (no `<img>`), with
  right-click, drag, select, copy and print blocked, and the phone blurs when the app loses focus or
  a screenshot shortcut is pressed. A web page can't stop an OS screenshot; this is deterrence.

## Run it locally

Needs Node 22+ and a Neon project with Realtime enabled.

```bash
npm install
cp .env.example .env.local   # fill in; use a separate Neon branch in .env.test
npm run db:migrate
npm run seed                  # admin user (from ADMIN_USERNAME / ADMIN_PASSWORD) + demo game DEMO01
npm run dev
```

Neon Realtime only accepts browser connections from its allowed origins (no wildcards). Add every
origin you open the app from, e.g. `http://localhost:3000`, in the Neon console.

## Tests

```bash
npm test                    # unit (rules, auth, UI kit, hooks)
npm run test:integration    # engine + API against the Neon test branch (.env.test)
npm run test:e2e            # Playwright: builds and starts the app on :3100 against .env.test
npm run test:load           # 2 games x 30 players over real Realtime (needs a running app)
```

## Deploy (Vercel)

1. Import the repo, set the env vars from `.env.example` (never with a `NEXT_PUBLIC_` prefix).
2. Run migrations and the seed against the production branch.
3. Add the production origin (e.g. `https://your-app.vercel.app`) to Neon Realtime's allowed
   origins, or browsers will stay on the polling fallback.
4. Keep the Vercel function region next to the Neon region (default `iad1` ↔ `aws-us-east-1`).
