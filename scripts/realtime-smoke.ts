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
    await fetch(`${BASE}/api/games/${code}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Smoke", avatar: "sunny" }) });
    await sub.awaitRows((rows) => rows[0]?.player_count === 1, 10_000);
    const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
    console.log(`admin action → live row, from request start: ${sorted(fromRequest).join(", ")} ms`);
    console.log(`admin action → live row, after HTTP response: ${sorted(fromResponse).join(", ")} ms`);
    console.log(`join → player_count on live row: ${Math.round(performance.now() - joinStart)} ms`);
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
