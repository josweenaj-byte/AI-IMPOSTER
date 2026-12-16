/**
 * Load test: two games running at once, 30 players each (60 in all). There is no cap; raise the count to push harder.
 * Every player holds its own Realtime WebSocket, like a phone would. For several questions:
 * the host starts the question, every player answers as soon as its live row shows it, the host
 * reveals. Reports how long the question took to reach each player, answer latency, and checks
 * that every answer was recorded exactly once.
 *
 *   npx tsx scripts/load-test.ts [baseUrl]        (default http://localhost:3101, .env.local)
 *
 * Note: latency includes this machine's round trip to Neon/the app. On Vercel next to Neon,
 * database round trips are ~1–2 ms instead of ~240 ms from a laptop in India.
 */
import { config } from "dotenv";
import WebSocket from "ws";

import type { PublicStateRow } from "../src/lib/game/types";

config({ path: process.env.DOTENV_FILE ?? ".env.local", quiet: true });

const BASE = process.argv[2] ?? "http://localhost:3101";
const GAMES = 2;
const PLAYERS_PER_GAME = 30;
const QUESTIONS = 3;
const AVATARS = ["shell", "tide", "dune", "coral", "kelp", "reef", "gull", "surf", "lagoon", "pier", "drift", "palm"];

type Sub = {
  awaitRows: (pred: (rows: readonly PublicStateRow[]) => boolean, timeoutMs: number) => Promise<unknown>;
  onChange: (fn: (s: { data?: readonly PublicStateRow[] }) => void) => () => void;
  unsubscribe: () => void;
};

const pct = (arr: number[], p: number) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const summary = (label: string, arr: number[]) =>
  console.log(`${label.padEnd(38)} n=${String(arr.length).padStart(3)}  p50=${pct(arr, 50)} ms  p95=${pct(arr, 95)} ms  max=${Math.max(...arr)} ms`);

async function main() {
  const { createRealtimeClient } = await import("@neon/realtime/client");
  const realtimeUrl = process.env.NEON_REALTIME_URL!;

  const login = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error(`admin login failed ${login.status}`);
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  const admin = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", cookie, ...(init.headers ?? {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${JSON.stringify(body)}`);
    return body;
  };

  const games = (await admin("/api/admin/games")).games as { id: string; code: string }[];
  const demo = games.find((g) => g.code === "DEMO01");
  if (!demo) throw new Error("Seed the DEMO01 game first (npm run seed)");

  const created: { id: string; code: string }[] = [];
  const clients: { close: () => void }[] = [];
  const subs: Sub[] = [];
  const failures: string[] = [];
  const delivery: number[] = [];
  const answerLatency: number[] = [];
  const joinLatency: number[] = [];
  const heartbeats: ReturnType<typeof setInterval>[] = [];

  try {
    for (let g = 0; g < GAMES; g++) {
      const { game } = await admin("/api/admin/games", { method: "POST", body: JSON.stringify({ name: `load test ${g + 1}`, rehearsal: true }) });
      await admin(`/api/admin/games/${game.id}/copy-questions`, { method: "POST", body: JSON.stringify({ fromGameId: demo.id }) });
      created.push(game);
    }
    const questionsByGame = await Promise.all(
      created.map(async (g) => ((await admin(`/api/admin/games/${g.id}/questions`)).questions as { id: string; round: number }[]).filter((q) => q.round === 1)),
    );
    console.log(`games ${created.map((g) => g.code).join(", ")}; joining ${GAMES * PLAYERS_PER_GAME} players…`);

    // Players: join, then each opens its own Realtime connection and subscribes to the public row.
    const players = (
      await Promise.all(
        created.flatMap((g, gi) =>
          Array.from({ length: PLAYERS_PER_GAME }, async (_, i) => {
            const t = performance.now();
            const res = await fetch(`${BASE}/api/games/${g.code}/join`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ name: `Load ${gi + 1}-${i + 1}`, avatar: AVATARS[i % AVATARS.length] }),
            });
            joinLatency.push(Math.round(performance.now() - t));
            const body = await res.json();
            if (!res.ok) {
              failures.push(`join ${g.code}#${i}: ${res.status} ${body?.error?.code}`);
              return null;
            }
            return { game: g, token: body.token as string, name: `Load ${gi + 1}-${i + 1}` };
          }),
        ),
      )
    ).filter((p): p is NonNullable<typeof p> => p !== null);
    // Like a phone: a heartbeat every 10 s (a question waits for players seen in the last 30 s).
    for (const p of players) {
      const beat = () =>
        void fetch(`${BASE}/api/games/${p.game.code}/heartbeat`, { method: "POST", headers: { authorization: `Bearer ${p.token}` } }).catch(() => {});
      beat();
      heartbeats.push(setInterval(beat, 10_000));
    }

    const sealed = new Map<string, unknown>();
    for (const g of created) {
      sealed.set(g.code, await (await fetch(`${BASE}/api/games/${g.code}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "public" }) })).json());
    }
    const playerSubs = await Promise.all(
      players.map(async (p) => {
        const client = createRealtimeClient({
          url: realtimeUrl,
          webSocketFactory: (u, protocols) => new WebSocket(u, protocols, { headers: { origin: BASE } }) as unknown as globalThis.WebSocket,
        });
        clients.push(client);
        const sub = client.subscribe<PublicStateRow>(sealed.get(p.game.code) as never) as unknown as Sub;
        subs.push(sub);
        await sub.awaitRows((rows) => rows.length === 1, 30_000);
        return { ...p, sub };
      }),
    );
    console.log(`${playerSubs.length} players live on Realtime`);

    for (let q = 0; q < QUESTIONS; q++) {
      const starts = new Map<string, number>();
      const done: Promise<void>[] = [];
      for (const p of playerSubs) {
        const questionId = questionsByGame[created.indexOf(p.game)][q].id;
        done.push(
          (async () => {
            await p.sub.awaitRows((rows) => rows[0]?.phase === "QUESTION" && rows[0]?.active_question_id === questionId, 30_000);
            delivery.push(Math.round(performance.now() - starts.get(p.game.id)!));
            const choice = Math.random() < 0.5 ? "AI" : "HUMAN";
            const t = performance.now();
            const res = await fetch(`${BASE}/api/games/${p.game.code}/answer`, {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Bearer ${p.token}` },
              body: JSON.stringify({ choice }),
            });
            answerLatency.push(Math.round(performance.now() - t));
            if (!res.ok) failures.push(`answer q${q + 1} ${p.name}: ${res.status} ${(await res.json())?.error?.code}`);
          })().catch((err) => void failures.push(`q${q + 1} ${p.name}: ${(err as Error).message}`)),
        );
      }
      // Host starts the question in both games at once.
      await Promise.all(
        created.map((g, gi) => {
          starts.set(g.id, performance.now());
          return admin(`/api/admin/games/${g.id}/actions`, { method: "POST", body: JSON.stringify({ action: "start_question", questionId: questionsByGame[gi][q].id }) });
        }),
      );
      await Promise.all(done);
      // Every answer must be counted exactly once before the reveal.
      for (const g of created) {
        const state = (await (await fetch(`${BASE}/api/games/${g.code}/state`)).json()).public as PublicStateRow;
        if (state.answered_count !== PLAYERS_PER_GAME) failures.push(`q${q + 1} ${g.code}: answered_count ${state.answered_count} != ${PLAYERS_PER_GAME}`);
        if (state.phase === "QUESTION") await admin(`/api/admin/games/${g.id}/actions`, { method: "POST", body: JSON.stringify({ action: "reveal" }) });
      }
      console.log(`question ${q + 1} done`);
    }

    // Scores applied once per answer: everyone answered every question exactly once.
    for (const g of created) {
      const lb = (await (await fetch(`${BASE}/api/games/${g.code}/state`)).json()).leaderboard as { total_answered: number; name: string }[];
      for (const row of lb) if (row.total_answered !== QUESTIONS) failures.push(`${g.code} ${row.name}: total_answered ${row.total_answered} != ${QUESTIONS}`);
    }

    console.log("\n=== Load test results ===");
    console.log(`${GAMES} games x ${PLAYERS_PER_GAME} players, ${QUESTIONS} questions, base ${BASE}`);
    summary("join request", joinLatency);
    summary("host start -> question on each phone", delivery);
    summary("answer request", answerLatency);
    console.log(failures.length ? `FAILURES (${failures.length}):\n  ${failures.slice(0, 20).join("\n  ")}` : "No lost, duplicate or failed answers.");
    process.exitCode = failures.length ? 1 : 0;
  } finally {
    heartbeats.forEach(clearInterval);
    for (const s of subs) s.unsubscribe();
    for (const c of clients) c.close();
    for (const g of created) await admin(`/api/admin/games/${g.id}`, { method: "DELETE" }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
