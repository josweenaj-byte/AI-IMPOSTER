"use client";

import type { LiveQuerySnapshot, MaterializedLiveQuerySubscription, RealtimeClient, SealedLiveQuery } from "@neon/realtime/client";
// @neon/realtime-react ships without a "use client" directive: import it only from client modules.
import { useRealtimeClient } from "@neon/realtime-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  apiFetch,
  ApiError,
  getAdminState,
  getGameState,
  requestTick,
  reviveAdminGame,
  sendHeartbeat,
} from "../lib/client/api";
import { ANSWER_GRACE_MS, rankPlayers, usesFinaleScore } from "../lib/game/rules";
import type { AdminGameRow, LeaderboardRow, MeRow, PublicStateRow, RankedRow, VoteRow } from "../lib/game/types";
import { serverNow, useServerClock } from "./useServerClock";

/**
 * useGameLive — the one data hook for the player, stage and admin screens.
 *
 *   const { state, leaderboard, me, votes, adminGame, status, now, playerGone } =
 *     useGameLive({ code, role: "player", token });
 *
 * - Subscribes to sealed Neon Realtime queries (public state + leaderboard, plus `me` for a player
 *   with a token, plus `votes` + `game` for the admin) and renews them before they expire.
 * - Falls back to polling GET …/state every 2 s when Realtime isn't `live` 5 s after mounting, or
 *   when a subscription errors; stops polling once every subscription is live again. Errored
 *   subscriptions are retried every 15 s.
 * - Calls POST /tick once per deadline: `question_ends_at + 750 ms grace + 300 ms`, or
 *   `auto_next_at + 300 ms` in an auto-run reveal (players add 0-400 ms jitter so the stage/admin
 *   usually go first). The server re-checks its own clock, so extra ticks are harmless.
 * - Players with a token send a heartbeat every 10 s (drives "everyone answered" fast-advance).
 *
 * Must render under <RealtimeRoot>. `status`: "connecting" → "live", or "polling" in fallback, or
 * "error" when even polling fails (show the quiet "reconnecting" chip for anything but "live").
 */
export type LiveStatus = "connecting" | "live" | "polling" | "error";
export type GameLiveRole = "player" | "stage" | "admin";

export type UseGameLiveOptions = {
  code: string;
  role: GameLiveRole;
  /** Player token (role "player"); enables `me` and heartbeats. */
  token?: string | null;
  /** Required for role "admin". */
  gameId?: string;
  /** Rows rendered on the server, shown until the first live/polled result. */
  initial?: { state?: PublicStateRow | null; leaderboard?: LeaderboardRow[] };
};

export type UseGameLiveResult = {
  state: PublicStateRow | null;
  /** Ranked with rankPlayers; `display_score` switches to finale points when finaleResetScores applies. */
  leaderboard: RankedRow[];
  me: MeRow | null;
  /** Admin only: live vote split for the running question. */
  votes?: VoteRow[];
  /** Admin only: the full game row (correct slot, settings, completed ids). */
  adminGame?: AdminGameRow | null;
  status: LiveStatus;
  /** Server-corrected epoch ms. Use for every countdown. */
  now: () => number;
  /** True once we know the token's player no longer exists (kicked / game reset): clear the token. */
  playerGone: boolean;
  /** Has any data arrived yet (live, polled or initial)? */
  loaded: boolean;
};

export const FALLBACK_AFTER_MS = 5_000;
export const POLL_INTERVAL_MS = 2_000;
export const HEARTBEAT_MS = 10_000;
export const TICK_DELAY_MS = 300;
export const RESUBSCRIBE_MS = 15_000;
const RENEW_BEFORE_MS = 15_000;

type Kind = "public" | "leaderboard" | "me" | "votes" | "game";
type SubStatus = LiveQuerySnapshot<unknown>["status"];

type Data = {
  state: PublicStateRow | null;
  leaderboard: LeaderboardRow[];
  me: MeRow | null;
  votes: VoteRow[];
  adminGame: AdminGameRow | null;
  loaded: boolean;
};

/**
 * Opens one materialized subscription and keeps its capability fresh. Returns a disposer.
 * `onFatal` gets errors that retrying can't fix (401/403/404 from the seal endpoint).
 */
export function openLiveQuery<Row>(
  client: RealtimeClient,
  fetchSealed: () => Promise<SealedLiveQuery<Row>>,
  handlers: { onData: (rows: readonly Row[]) => void; onStatus: (status: SubStatus) => void; onFatal: (err: unknown) => void },
): () => void {
  let closed = false;
  let sub: MaterializedLiveQuerySubscription<Row> | undefined;
  let renewTimer: ReturnType<typeof setTimeout> | undefined;
  let renewing = false;

  const isFatal = (err: unknown) => err instanceof ApiError && [401, 403, 404].includes(err.status);

  const scheduleRenew = (expiresAt: number) => {
    clearTimeout(renewTimer);
    renewTimer = setTimeout(renew, Math.max(1_000, expiresAt - serverNow() - RENEW_BEFORE_MS));
  };

  async function renew() {
    if (closed || !sub || renewing) return;
    renewing = true;
    try {
      const q = await fetchSealed();
      if (closed) return;
      await sub.renew(q);
      scheduleRenew(q.expiresAt);
    } catch (err) {
      if (closed) return;
      if (isFatal(err)) handlers.onFatal(err);
      else {
        clearTimeout(renewTimer);
        renewTimer = setTimeout(renew, 3_000);
      }
    } finally {
      renewing = false;
    }
  }

  const emit = (snap: LiveQuerySnapshot<Row>) => {
    if (closed) return;
    if (snap.data) handlers.onData(snap.data);
    handlers.onStatus(snap.status);
    if (snap.status === "stale") void renew();
  };

  void (async () => {
    try {
      const q = await fetchSealed();
      if (closed) return;
      sub = client.subscribe(q);
      sub.onChange(emit);
      emit(sub.getSnapshot());
      scheduleRenew(q.expiresAt);
    } catch (err) {
      if (closed) return;
      if (isFatal(err)) handlers.onFatal(err);
      else handlers.onStatus("error");
    }
  })();

  return () => {
    closed = true;
    clearTimeout(renewTimer);
    sub?.unsubscribe();
  };
}

/** The next moment this client should call /tick, keyed so each deadline fires once. */
export function tickDeadline(state: PublicStateRow | null): { key: string; at: number } | null {
  if (!state) return null;
  if (state.phase === "QUESTION" && !state.timer_expired && state.question_ends_at) {
    const ends = new Date(state.question_ends_at).getTime();
    return { key: `q:${state.active_question_id}:${ends}`, at: ends + ANSWER_GRACE_MS + TICK_DELAY_MS };
  }
  if (state.phase === "REVEAL" && state.auto_run && state.auto_next_at) {
    const at = new Date(state.auto_next_at).getTime();
    return { key: `r:${state.active_question_id}:${at}`, at: at + TICK_DELAY_MS };
  }
  return null;
}

export function useGameLive(options: UseGameLiveOptions): UseGameLiveResult {
  const { code, role, gameId } = options;
  const token = role === "player" ? (options.token ?? null) : null;
  const client = useRealtimeClient();
  const { now } = useServerClock();

  const [data, setData] = useState<Data>(() => ({
    state: options.initial?.state ?? null,
    leaderboard: options.initial?.leaderboard ?? [],
    me: null,
    votes: [],
    adminGame: null,
    loaded: options.initial?.state !== undefined,
  }));
  const [goneToken, setGoneToken] = useState<string | null>(null);
  const playerGone = token !== null && goneToken === token;
  const [generation, setGeneration] = useState(0);

  const kinds = useMemo<Kind[]>(() => {
    if (role === "admin") return ["public", "leaderboard", "votes", "game"];
    return token && !playerGone ? ["public", "leaderboard", "me"] : ["public", "leaderboard"];
  }, [role, token, playerGone]);

  // Everything below is tagged with the session key so state from a previous code/token/attempt
  // never leaks into the current one (and no effect has to reset state synchronously).
  const sessionKey = `${code}|${role}|${gameId ?? ""}|${token ?? ""}|${kinds.join(",")}|${generation}`;
  const [statuses, setStatuses] = useState<{ key: string; map: Partial<Record<Kind, SubStatus>> }>({ key: "", map: {} });
  const [graceKey, setGraceKey] = useState("");
  const [pollState, setPollState] = useState<{ key: string; ok: boolean }>({ key: "", ok: true });

  const currentStatuses = statuses.key === sessionKey ? statuses.map : {};
  const allLive = kinds.every((k) => currentStatuses[k] === "live");
  const anyError = kinds.some((k) => currentStatuses[k] === "error");
  const shouldPoll = !allLive && (anyError || graceKey === sessionKey);

  // --- Realtime subscriptions -----------------------------------------------------------------
  useEffect(() => {
    const key = sessionKey;
    const base = role === "admin" ? `/api/admin/games/${gameId}/live` : `/api/games/${encodeURIComponent(code)}/live`;
    const fetchSealed = (kind: Kind) => () =>
      apiFetch<SealedLiveQuery<never>>(base, { method: "POST", body: { kind }, token: kind === "me" ? token : null });
    const setStatus = (kind: Kind, status: SubStatus) =>
      setStatuses((prev) => {
        const map = prev.key === key ? prev.map : {};
        return map[kind] === status ? (prev.key === key ? prev : { key, map }) : { key, map: { ...map, [kind]: status } };
      });

    const disposers = kinds.map((kind) =>
      openLiveQuery<unknown>(client, fetchSealed(kind), {
        onStatus: (s) => setStatus(kind, s),
        onFatal: () => {
          if (kind === "me" && token) setGoneToken(token);
          else setStatus(kind, "error");
        },
        onData: (rows) => {
          setData((prev) => {
            switch (kind) {
              case "public":
                return { ...prev, state: (rows[0] as PublicStateRow) ?? null, loaded: true };
              case "leaderboard":
                return { ...prev, leaderboard: rows as LeaderboardRow[] };
              case "votes":
                return { ...prev, votes: rows as VoteRow[] };
              case "game":
                return { ...prev, adminGame: (rows[0] as AdminGameRow) ?? null };
              case "me": {
                const me = (rows[0] as MeRow) ?? null;
                return { ...prev, me };
              }
            }
          });
          if (kind === "me" && rows.length === 0 && token) setGoneToken(token);
        },
      }),
    );
    return () => disposers.forEach((d) => d());
    // sessionKey covers code/role/gameId/token/kinds/generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, sessionKey]);

  // --- Fallback: start polling if not live within 5 s ------------------------------------------
  useEffect(() => {
    const key = sessionKey;
    const t = setTimeout(() => setGraceKey(key), FALLBACK_AFTER_MS);
    return () => clearTimeout(t);
  }, [sessionKey]);

  // --- Retry errored subscriptions -----------------------------------------------------------
  useEffect(() => {
    if (!anyError) return;
    const t = setTimeout(() => setGeneration((g) => g + 1), RESUBSCRIBE_MS);
    return () => clearTimeout(t);
  }, [anyError, sessionKey]);

  // --- First paint + polling ------------------------------------------------------------------
  const pollKey = shouldPoll ? `poll|${sessionKey}` : `once|${code}|${role}|${gameId ?? ""}|${token ?? ""}`;
  useEffect(() => {
    const key = sessionKey;
    const controller = new AbortController();
    let inFlight = false;
    const pollOnce = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        if (role === "admin") {
          if (!gameId) return;
          const res = await getAdminState(gameId, controller.signal);
          setData((prev) => ({
            ...prev,
            state: res.public,
            leaderboard: res.leaderboard,
            votes: res.votes,
            adminGame: reviveAdminGame(res.game),
            loaded: true,
          }));
        } else {
          const res = await getGameState(code, token, controller.signal);
          setData((prev) => ({ ...prev, state: res.public, leaderboard: res.leaderboard, me: res.me, loaded: true }));
          if (token && res.me === null) setGoneToken(token);
        }
        setPollState((p) => (p.key === key && p.ok ? p : { key, ok: true }));
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setPollState((p) => (p.key === key && !p.ok ? p : { key, ok: false }));
      } finally {
        inFlight = false;
      }
    };
    void pollOnce();
    const interval = shouldPoll ? setInterval(() => void pollOnce(), POLL_INTERVAL_MS) : undefined;
    return () => {
      controller.abort();
      if (interval) clearInterval(interval);
    };
    // pollKey changes exactly when polling starts/stops or the session changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollKey]);

  // --- Tick once per deadline ----------------------------------------------------------------
  const fired = useRef(new Set<string>());
  const deadline = useMemo(() => tickDeadline(data.state), [data.state]);
  const deadlineKey = deadline?.key;
  const deadlineAt = deadline?.at;
  useEffect(() => {
    if (!deadlineKey || deadlineAt === undefined || fired.current.has(deadlineKey)) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const jitter = role === "player" ? Math.floor(Math.random() * 400) : 0;
    let attempts = 0;
    const fire = async () => {
      fired.current.add(deadlineKey);
      attempts += 1;
      try {
        const res = await requestTick(code);
        // advanced:false while the deadline is still current means our clock ran early: re-check.
        if (!res.advanced && attempts < 3) timers.push(setTimeout(fire, 1_500));
      } catch {
        if (attempts < 3) timers.push(setTimeout(fire, 1_500));
      }
    };
    timers.push(setTimeout(fire, Math.max(0, deadlineAt - now() + jitter)));
    return () => timers.forEach(clearTimeout);
  }, [deadlineKey, deadlineAt, code, role, now]);

  // --- Heartbeat ------------------------------------------------------------------------------
  useEffect(() => {
    if (role !== "player" || !token || playerGone) return;
    const beat = () =>
      sendHeartbeat(code, token).catch((err) => {
        if (err instanceof ApiError && err.status === 401) setGoneToken(token);
      });
    void beat();
    const interval = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(interval);
  }, [role, token, code, playerGone]);

  const useFinale = data.state ? usesFinaleScore(data.state.public_settings, data.state.phase, data.state.current_round) : false;
  const leaderboard = useMemo(() => rankPlayers(data.leaderboard, { useFinaleScore: useFinale }), [data.leaderboard, useFinale]);

  const pollOk = pollState.key === sessionKey ? pollState.ok : true;
  const status: LiveStatus = allLive ? "live" : shouldPoll ? (pollOk ? "polling" : "error") : "connecting";

  return {
    state: data.state,
    leaderboard,
    me: playerGone ? null : data.me,
    ...(role === "admin" ? { votes: data.votes, adminGame: data.adminGame } : {}),
    status,
    now,
    playerGone,
    loaded: data.loaded,
  };
}
