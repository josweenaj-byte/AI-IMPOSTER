/**
 * Review Focus 5: Realtime never goes live (or errors) → the hook polls /state every 2 s; and it
 * calls /tick exactly once per deadline. Realtime client and fetch are faked; timers are fake.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicStateRow } from "@/lib/game/types";

type Snap = { status: string; error: unknown; data: readonly unknown[] | undefined };
type FakeSub = {
  kind: string;
  emit: (s: Partial<Snap>) => void;
  renew: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
};
const subs: FakeSub[] = [];

function makeSub(kind: string) {
  let snap: Snap = { status: "connecting", error: undefined, data: undefined };
  const listeners = new Set<(s: Snap) => void>();
  const sub = {
    kind,
    getSnapshot: () => snap,
    getState: () => ({ status: snap.status, error: snap.error }),
    onChange: (l: (s: Snap) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    onStateChange: () => () => {},
    onUpdate: () => () => {},
    awaitTxId: vi.fn(),
    awaitRows: vi.fn(),
    renew: vi.fn(async () => {}),
    unsubscribe: vi.fn(() => listeners.clear()),
    emit: (s: Partial<Snap>) => {
      snap = { ...snap, ...s };
      listeners.forEach((l) => l(snap));
    },
  };
  subs.push(sub);
  return sub;
}

const fakeClient = {
  subscribe: vi.fn((q: { capability: string }) => makeSub(q.capability)),
  close: vi.fn(),
};

vi.mock("@neon/realtime-react", () => ({ useRealtimeClient: () => fakeClient }));

import { FALLBACK_AFTER_MS, POLL_INTERVAL_MS, useGameLive } from "@/hooks/useGameLive";
import { __resetServerClock } from "@/hooks/useServerClock";

const CODE = "ABCDEF";
let calls: { url: string; method: string; at: number }[] = [];
let serverState: PublicStateRow;
/** How far the fake server clock is ahead of Date.now(), and how long /api/time takes. */
let serverOffset = 0;
let timeDelay = 0;
/** Overrides for /state and /tick responses. */
let stateStatus = 200;
let tickResponse: () => Response;

function questionState(id: string, endsAt: number): PublicStateRow {
  return {
    id: "g1",
    code: CODE,
    name: "Test",
    rehearsal: true,
    phase: "QUESTION",
    current_round: 1,
    active_question_id: id,
    active_type: "binary",
    active_prompt: "AI or human?",
    active_options: [{ slot: "HUMAN" }, { slot: "AI" }],
    question_started_at: new Date(endsAt - 25_000),
    question_ends_at: new Date(endsAt),
    question_duration_sec: 25,
    timer_expired: false,
    auto_run: true,
    auto_next_at: null,
    reveal: null,
    progress: { totals: { "1": 2 }, completed: {} },
    public_settings: { finalistCount: 5, finaleResetScores: false, mirrorImagesToPlayers: false },
    answered_count: 0,
    eligible_count: 1,
    player_count: 1,
    version: 1,
  };
}

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-16T10:00:00Z") });
  __resetServerClock();
  subs.length = 0;
  calls = [];
  serverState = questionState("q1", Date.now() + 3_000);
  serverOffset = 0;
  timeDelay = 0;
  stateStatus = 200;
  tickResponse = () => jsonRes({ advanced: true, phase: "REVEAL" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, at: Date.now() });
      if (url === "/api/time") {
        if (timeDelay) await new Promise((r) => setTimeout(r, timeDelay));
        return jsonRes({ now: Date.now() + serverOffset });
      }
      if (url.endsWith("/live")) {
        const kind = JSON.parse(String(init?.body)).kind;
        return jsonRes({ capability: kind, queryFingerprint: `fp-${kind}`, expiresAt: Date.now() + 60_000 });
      }
      const authed = new Headers(init?.headers).has("authorization");
      const me = authed ? { id: "p1", name: "Pat", joined_at: new Date().toISOString() } : null;
      if (url.endsWith("/state")) {
        if (stateStatus !== 200) return jsonRes({ error: { code: "GAME_NOT_FOUND", message: "gone" } }, stateStatus);
        return jsonRes({ public: serverState, leaderboard: [], me });
      }
      if (url.endsWith("/heartbeat")) return jsonRes({ ok: true });
      if (url.endsWith("/tick")) return tickResponse();
      return jsonRes({ error: { code: "NOPE", message: "nope" } }, 404);
    }),
  );
});

afterEach(() => {
  cleanup(); // unmount every hook so no earlier test's timers or fetches leak into the next
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const count = (suffix: string) => calls.filter((c) => c.url.endsWith(suffix)).length;
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useGameLive", () => {
  it("falls back to polling /state every 2 s when Realtime isn't live within 5 s, and stops once live", async () => {
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    expect(result.current.status).toBe("connecting");
    expect(subs.map((s) => s.kind).sort()).toEqual(["leaderboard", "public"]);
    expect(count("/state")).toBe(1); // first paint only
    expect(result.current.state?.active_question_id).toBe("q1");

    await advance(FALLBACK_AFTER_MS - 100);
    expect(count("/state")).toBe(1);
    expect(result.current.status).toBe("connecting");

    await advance(200);
    expect(result.current.status).toBe("polling");
    const atFallback = count("/state");
    expect(atFallback).toBe(2);
    await advance(POLL_INTERVAL_MS * 3);
    expect(count("/state")).toBe(atFallback + 3);

    // Realtime recovers: both subscriptions live → polling stops.
    act(() => {
      for (const s of subs) s.emit({ status: "live", data: s.kind === "public" ? [serverState] : [] });
    });
    expect(result.current.status).toBe("live");
    const atLive = count("/state");
    await advance(POLL_INTERVAL_MS * 3);
    expect(count("/state")).toBe(atLive);
  });

  it("polls immediately when a subscription errors", async () => {
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    act(() => subs[0].emit({ status: "error", error: new Error("boom") }));
    expect(result.current.status).toBe("polling");
    await advance(POLL_INTERVAL_MS + 10);
    expect(count("/state")).toBeGreaterThanOrEqual(3);
  });

  it("calls /tick once per deadline (ends_at + 750 ms grace + 300 ms)", async () => {
    const endsAt = Date.now() + 3_000;
    serverState = questionState("q1", endsAt);
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    act(() => {
      for (const s of subs) s.emit({ status: "live", data: s.kind === "public" ? [serverState] : [] });
    });
    expect(result.current.status).toBe("live");

    await advance(endsAt - Date.now() + 750 + 300 - 50);
    expect(count("/tick")).toBe(0);
    await advance(100);
    expect(count("/tick")).toBe(1);

    // The same deadline re-delivered (new row objects, re-renders) must not tick again.
    act(() => subs.find((s) => s.kind === "public")!.emit({ data: [{ ...serverState, answered_count: 1 }] }));
    act(() => subs.find((s) => s.kind === "public")!.emit({ data: [{ ...serverState }] }));
    await advance(5_000);
    expect(count("/tick")).toBe(1);

    // A new question → a new deadline → exactly one more tick.
    const next = questionState("q2", Date.now() + 2_000);
    act(() => subs.find((s) => s.kind === "public")!.emit({ data: [next] }));
    await advance(2_000 + 1_050 + 10);
    expect(count("/tick")).toBe(2);
    await advance(10_000);
    expect(count("/tick")).toBe(2);
  });

  it("only the stage/admin tick an auto-run reveal; players send heartbeats", async () => {
    const at = Date.now() + 1_000;
    serverState = { ...questionState("q1", Date.now() - 5_000), phase: "REVEAL", timer_expired: true, auto_next_at: new Date(at) };
    renderHook(() => useGameLive({ code: CODE, role: "player", token: "tok" }));
    await advance(10);
    expect(subs.map((s) => s.kind).sort()).toEqual(["leaderboard", "me", "public"]);
    expect(count("/heartbeat")).toBe(1);
    await advance(1_000 + 300 + 400 + 10);
    expect(count("/tick")).toBe(0); // phones never drive auto-run
    await advance(10_000);
    expect(count("/tick")).toBe(0);
    expect(count("/heartbeat")).toBe(2);

    serverState = { ...serverState, auto_next_at: new Date(Date.now() + 1_000) };
    const before = subs.length;
    renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    act(() => subs.slice(before).find((s) => s.kind === "public")!.emit({ status: "live", data: [serverState] }));
    await advance(1_000 + 300 + 10);
    expect(count("/tick")).toBe(1);
  });

  it("an errored subscription keeps polling going and is re-opened alone; healthy ones stay up", async () => {
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    const [pub, board] = [subs.find((s) => s.kind === "public")!, subs.find((s) => s.kind === "leaderboard")!];
    act(() => {
      pub.emit({ status: "live", data: [serverState] });
      board.emit({ status: "live", data: [] });
    });
    expect(result.current.status).toBe("live");
    await advance(FALLBACK_AFTER_MS + 100);
    const before = count("/state");

    act(() => board.emit({ status: "error", error: new Error("boom") }));
    expect(result.current.status).toBe("polling");
    // Polls every 2 s for the whole time the subscription is down, including across the re-open.
    for (let i = 0; i < 10; i++) await advance(POLL_INTERVAL_MS);
    expect(count("/state")).toBeGreaterThanOrEqual(before + 10);
    expect(pub.unsubscribe).not.toHaveBeenCalled();
    expect(board.unsubscribe).toHaveBeenCalledTimes(1);
    const reopened = subs.filter((s) => s.kind === "leaderboard");
    expect(reopened).toHaveLength(2);
    expect(subs.filter((s) => s.kind === "public")).toHaveLength(1);
    expect(result.current.status).toBe("polling"); // still not all live: keep polling
    act(() => reopened[1].emit({ status: "live", data: [] }));
    expect(result.current.status).toBe("live");
    const atLive = count("/state");
    await advance(POLL_INTERVAL_MS * 3);
    expect(count("/state")).toBe(atLive);
  });

  it("drops live or polled rows older than the one on screen", async () => {
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    const pub = subs.find((s) => s.kind === "public")!;
    act(() => pub.emit({ status: "live", data: [{ ...serverState, version: 7, answered_count: 4 }] }));
    expect(result.current.state?.answered_count).toBe(4);
    act(() => pub.emit({ data: [{ ...serverState, version: 6, answered_count: 3 }] }));
    expect(result.current.state).toMatchObject({ version: 7, answered_count: 4 });
    // A slow poll that read the row before the last live update arrives late: ignored.
    serverState = { ...serverState, version: 5, answered_count: 2 };
    await advance(FALLBACK_AFTER_MS + POLL_INTERVAL_MS + 100);
    expect(count("/state")).toBeGreaterThanOrEqual(2);
    expect(result.current.state).toMatchObject({ version: 7, answered_count: 4 });
    serverState = { ...serverState, version: 8, answered_count: 5 };
    await advance(POLL_INTERVAL_MS);
    expect(result.current.state).toMatchObject({ version: 8, answered_count: 5 });
  });

  it("re-schedules the tick when the server clock syncs, and retries while the deadline stands", async () => {
    // The server clock is 5 s ahead; /api/time answers slowly, so the first schedule uses offset 0.
    serverOffset = 5_000;
    timeDelay = 300;
    const endsAt = Date.now() + serverOffset + 3_000; // server time
    serverState = questionState("q1", endsAt);
    let ticks = 0;
    tickResponse = () => (++ticks === 1 ? jsonRes({ advanced: false, phase: "QUESTION" }) : jsonRes({ advanced: true, phase: "REVEAL" }));
    const start = Date.now();
    renderHook(() => useGameLive({ code: CODE, role: "stage" }));
    await advance(10);
    // The state is on screen before the clock has synced (3 samples x 300 ms).
    expect(count("/api/time")).toBeLessThan(3);
    // Due at local +3 s +1.05 s once synced (it would be +8.05 s on the unsynced clock).
    await advance(3_000 + 1_050 + 200);
    expect(count("/tick")).toBe(1);
    expect(calls.find((c) => c.url.endsWith("/tick"))!.at - start).toBeLessThan(4_300);
    await advance(1_500 + 100); // advanced:false, deadline unchanged: one retry
    expect(count("/tick")).toBe(2);
    await advance(20_000); // advanced: done
    expect(count("/tick")).toBe(2);
  });

  it("stops ticking and polling once the game is gone", async () => {
    stateStatus = 404;
    serverState = questionState("q1", Date.now() + 1_000);
    const { result } = renderHook(() => useGameLive({ code: CODE, role: "stage", initial: { state: serverState } }));
    await advance(10);
    expect(result.current.gameGone).toBe(true);
    expect(result.current.state).toBeNull();
    await advance(FALLBACK_AFTER_MS + POLL_INTERVAL_MS * 5);
    expect(count("/tick")).toBe(0);
    expect(count("/state")).toBe(1);
  });
});
