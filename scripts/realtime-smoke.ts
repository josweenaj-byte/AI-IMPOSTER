/**
 * Smoke test of the real Realtime path against a running app (default http://localhost:3100,
 * `next dev -p 3100`, .env.local = main branch):
 *   admin login → create game → seal the public live query over HTTP → subscribe over WebSocket
 *   (as a browser at that origin would) → trigger admin actions → measure how long until the change
 *   arrives. Deletes the game afterwards.
 *
 *   npx tsx scripts/realtime-smoke.ts [baseUrl]
 */
import { config } from "dotenv";
import WebSocket from "ws";

import type { PublicStateRow } from "../src/lib/game/types";

config({ path: process.env.DOTENV_FILE ?? ".env.local", quiet: true });

const BASE = process.argv[2] ?? "http://localhost:3100";
const ROUNDS = 6;
const ANSWERERS = 8;

async function main() {
  const { createRealtimeClient } = await import("@neon/realtime/client");
  const url = process.env.NEON_REALTIME_URL;
  if (!url) throw new Error("NEON_REALTIME_URL missing");

  const login = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error(`login failed ${login.status}`);
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  const admin = (path: string, init: RequestInit = {}) =>
    fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", cookie, ...(init.headers ?? {}) } });

  const created = await (await admin("/api/admin/games", { method: "POST", body: JSON.stringify({ name: "realtime smoke", rehearsal: true }) })).json();
  const { id, code } = created.game as { id: string; code: string };
  console.log(`game ${code}`);

  const client = createRealtimeClient({
    url,
    webSocketFactory: (u, protocols) => new WebSocket(u, protocols, { headers: { origin: BASE } }) as unknown as globalThis.WebSocket,
  });
  try {
    const seal = async () => (await fetch(`${BASE}/api/games/${code}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "public" }) })).json();
    const sealed = await seal();
    const t0 = performance.now();
    const sub = client.subscribe<PublicStateRow>(sealed);
    await sub.awaitRows((rows) => rows.length === 1, 20_000);
    console.log(`first result in ${Math.round(performance.now() - t0)} ms, status ${sub.getState().status}`);

    const fromRequest: number[] = [];
    const fromResponse: number[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      const target = i % 2 === 0 ? "LEADERBOARD" : "LOBBY";
      let arrived = 0;
      const stop = sub.onChange((s) => {
        if (!arrived && s.data?.[0]?.phase === target) arrived = performance.now();
      });
      const start = performance.now();
      const res = await admin(`/api/admin/games/${id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: target === "LEADERBOARD" ? "show_leaderboard" : "lobby" }),
      });
      const responded = performance.now();
      if (!res.ok) throw new Error(`action failed ${res.status}`);
      await sub.awaitRows((rows) => rows[0]?.phase === target, 10_000);
      arrived ||= performance.now();
      stop();
      fromRequest.push(Math.round(arrived - start));
      fromResponse.push(Math.round(arrived - responded));
    }
    // A player join shows up as player_count on the same query.
    const joinStart = performance.now();
    const first = await fetch(`${BASE}/api/games/${code}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Smoke", avatar: "sunny" }) });
    const tokens: string[] = [((await first.json()) as { token: string }).token];
    await sub.awaitRows((rows) => rows[0]?.player_count === 1, 10_000);
    const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
    console.log(`admin action → live row, from request start: ${sorted(fromRequest).join(", ")} ms`);
    console.log(`admin action → live row, after HTTP response: ${sorted(fromResponse).join(", ")} ms`);
    console.log(`join → player_count on live row: ${Math.round(performance.now() - joinStart)} ms`);

    // Answer → answered_count lag (the "x of y answered" counter), and how long a reveal waits behind
    // a burst of answers. Needs the seeded DEMO01 game to copy round 1 questions from.
    const games = ((await (await admin("/api/admin/games")).json()) as { games: { id: string; code: string }[] }).games;
    const demo = games.find((g) => g.code === "DEMO01");
    if (!demo) {
      console.log("(no DEMO01 game: skipping the answer-lag part; run npm run seed)");
    } else {
      await admin(`/api/admin/games/${id}/copy-questions`, { method: "POST", body: JSON.stringify({ fromGameId: demo.id }) });
      // Manual mode, no fast advance, so the counter is all that changes while answers arrive.
      await admin(`/api/admin/games/${id}`, { method: "PATCH", body: JSON.stringify({ settings: { fastAdvanceWhenAllAnswered: false } }) });
      const qs = ((await (await admin(`/api/admin/games/${id}/questions`)).json()) as { questions: { id: string; round: number }[] }).questions.filter((q) => q.round === 1);
      for (let i = 2; i <= ANSWERERS; i++) {
        const res = await fetch(`${BASE}/api/games/${code}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `Smoke ${i}`, avatar: "sunny" }) });
        tokens.push(((await res.json()) as { token: string }).token);
      }
      const answer = (token: string) =>
        fetch(`${BASE}/api/games/${code}/answer`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ choice: "AI" }) });

      // 1) One answer at a time: response → live answered_count.
      await admin(`/api/admin/games/${id}/actions`, { method: "POST", body: JSON.stringify({ action: "start_question", questionId: qs[0].id }) });
      await sub.awaitRows((rows) => rows[0]?.phase === "QUESTION" && rows[0]?.active_question_id === qs[0].id, 10_000);
      const seqLag: number[] = [];
      for (let i = 0; i < tokens.length; i++) {
        let arrived = 0;
        const stop = sub.onChange((s) => {
          if (!arrived && (s.data?.[0]?.answered_count ?? 0) >= i + 1) arrived = performance.now();
        });
        const res = await answer(tokens[i]);
        const responded = performance.now();
        if (!res.ok) throw new Error(`answer failed ${res.status}`);
        try {
          await sub.awaitRows((rows) => (rows[0]?.answered_count ?? 0) >= i + 1, 30_000);
        } catch (err) {
          const polled = ((await (await fetch(`${BASE}/api/games/${code}/state`)).json()) as { public: PublicStateRow }).public;
          console.log(`answer ${i + 1}: live row stuck at answered_count=${sub.getSnapshot().data?.[0]?.answered_count}, status ${sub.getState().status}; /state says ${polled.answered_count}`);
          throw err;
        }
        arrived ||= performance.now();
        stop();
        seqLag.push(Math.round(arrived - responded));
      }
      console.log(`answer → answered_count (one at a time), after HTTP response: ${sorted(seqLag).join(", ")} ms`);

      // 2) Everyone at once, then the host reveals: how long until the count is complete, and
      //    how long the reveal takes to reach the live row.
      await admin(`/api/admin/games/${id}/actions`, { method: "POST", body: JSON.stringify({ action: "start_question", questionId: qs[1].id }) });
      await sub.awaitRows((rows) => rows[0]?.phase === "QUESTION" && rows[0]?.active_question_id === qs[1].id, 10_000);
      let complete = 0;
      const stopBurst = sub.onChange((s) => {
        if (!complete && s.data?.[0]?.answered_count === tokens.length) complete = performance.now();
      });
      const responses = await Promise.all(
        tokens.map(async (t) => {
          const res = await answer(t);
          if (!res.ok) throw new Error(`burst answer failed ${res.status} ${JSON.stringify(await res.json())}`);
          return performance.now();
        }),
      );
      const lastResponse = Math.max(...responses);
      try {
        await sub.awaitRows((rows) => rows[0]?.answered_count === tokens.length, 30_000);
      } catch (err) {
        const polled = ((await (await fetch(`${BASE}/api/games/${code}/state`)).json()) as { public: PublicStateRow }).public;
        console.log(`live row stuck at answered_count=${sub.getSnapshot().data?.[0]?.answered_count}; /state says ${polled.answered_count}`);
        throw err;
      }
      complete ||= performance.now();
      stopBurst();
      const revealStart = performance.now();
      await admin(`/api/admin/games/${id}/actions`, { method: "POST", body: JSON.stringify({ action: "reveal" }) });
      const revealResponded = performance.now();
      await sub.awaitRows((rows) => rows[0]?.phase === "REVEAL", 15_000);
      const revealArrived = performance.now();
      console.log(`burst of ${tokens.length} answers: last response → answered_count=${tokens.length} on live row: ${Math.round(complete - lastResponse)} ms`);
      console.log(`reveal right after the burst → live row: ${Math.round(revealArrived - revealStart)} ms from request, ${Math.round(revealArrived - revealResponded)} ms after response`);
    }
    sub.unsubscribe();
  } finally {
    client.close();
    await admin(`/api/admin/games/${id}`, { method: "DELETE" });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
