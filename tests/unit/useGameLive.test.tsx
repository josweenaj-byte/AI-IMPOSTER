/**
 * Review Focus 5: Realtime never goes live (or errors) → the hook polls /state every 2 s; and it
 * calls /tick exactly once per deadline. Realtime client and fetch are faked; timers are fake.
 */
import { act, renderHook } from "@testing-library/react";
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
let calls: { url: string; method: string }[] = [];
let serverState: PublicStateRow;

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
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      if (url === "/api/time") return jsonRes({ now: Date.now() });
      if (url.endsWith("/live")) {
        const kind = JSON.parse(String(init?.body)).kind;
        return jsonRes({ capability: kind, queryFingerprint: `fp-${kind}`, expiresAt: Date.now() + 60_000 });
      }
      const authed = new Headers(init?.headers).has("authorization");
      const me = authed ? { id: "p1", name: "Pat", joined_at: new Date().toISOString() } : null;
      if (url.endsWith("/state")) return jsonRes({ public: serverState, leaderboard: [], me });
      if (url.endsWith("/heartbeat")) return jsonRes({ ok: true });
      if (url.endsWith("/tick")) return jsonRes({ advanced: true, phase: "REVEAL" });
      return jsonRes({ error: { code: "NOPE", message: "nope" } }, 404);
    }),
  );
});

afterEach(() => {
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

  it("ticks an auto-run reveal at auto_next_at, and players send heartbeats", async () => {
    const at = Date.now() + 1_000;
    serverState = { ...questionState("q1", Date.now() - 5_000), phase: "REVEAL", timer_expired: true, auto_next_at: new Date(at) };
    renderHook(() => useGameLive({ code: CODE, role: "player", token: "tok" }));
    await advance(10);
    expect(subs.map((s) => s.kind).sort()).toEqual(["leaderboard", "me", "public"]);
    expect(count("/heartbeat")).toBe(1);
    await advance(1_000 + 300 + 400 + 10); // + up to 400 ms player jitter
    expect(count("/tick")).toBe(1);
    await advance(10_000);
    expect(count("/tick")).toBe(1);
    expect(count("/heartbeat")).toBe(2);
  });
});
