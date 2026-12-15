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
 *   const { state, leaderboard, me, votes, adminGame, status, now, playerGone, gameGone } =
 *     useGameLive({ code, role: "player", token });
 *
 * - Subscribes to sealed Neon Realtime queries (public state + leaderboard, plus `me` for a player
 *   with a token, plus `votes` + `game` for the admin) and renews them before they expire.
 * - Falls back to polling GET …/state every 2 s when Realtime isn't `live` 5 s after mounting, or at
 *   once when a subscription errors, and keeps polling until EVERY needed subscription is live. An
 *   errored subscription is re-opened on its own after 15 s; the healthy ones are left alone.
 *   Polled rows only fill in kinds that aren't live.
 * - Never goes backwards: public/game rows carry `version` (bumped on every write of the game row);
 *   a live or polled row older than the one on screen is dropped.
 * - Calls POST /tick per deadline: `question_ends_at + 750 ms grace + 300 ms` (everyone; players add
 *   0-400 ms jitter so the stage/admin usually go first), or `auto_next_at + 300 ms` in an auto-run
 *   reveal (stage and admin only: phones never drive auto-run). Timers follow the server clock and
 *   are re-scheduled when it syncs; while the deadline is unchanged a tick that didn't advance is
 *   retried a few times with backoff. The server re-checks its own clock, so extra ticks are harmless.
 * - Players with a token send a heartbeat every 10 s and when the page becomes visible again (drives
 *   who a question waits for).
 * - `gameGone`: the game was deleted (404s, or the public row disappeared). Ticking and polling stop.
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
  /** True once we know the game itself no longer exists (deleted). `state` is null then. */
  gameGone: boolean;
  /** Has any data arrived yet (live, polled or initial)? */
  loaded: boolean;
};

export const FALLBACK_AFTER_MS = 5_000;
export const POLL_INTERVAL_MS = 2_000;
export const HEARTBEAT_MS = 10_000;
export const TICK_DELAY_MS = 300;
export const RESUBSCRIBE_MS = 15_000;
/** A tick that didn't advance (or failed) is retried while its deadline is unchanged, this often. */
export const TICK_RETRY_MS = 1_500;
export const TICK_MAX_ATTEMPTS = 5;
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

/**
 * The next moment this client should call /tick, keyed so each deadline fires once. Everyone ticks
 * question timers; only the stage and the admin tick an auto-run reveal (`auto_next_at`), so the
 * pace of an auto-run round is set by the screens the host controls, never by phones.
 */
export function tickDeadline(state: PublicStateRow | null, role: GameLiveRole): { key: string; at: number } | null {
  if (!state) return null;
  if (state.phase === "QUESTION" && !state.timer_expired && state.question_ends_at) {
    const ends = new Date(state.question_ends_at).getTime();
    return { key: `q:${state.active_question_id}:${ends}`, at: ends + ANSWER_GRACE_MS + TICK_DELAY_MS };
  }
  if (role !== "player" && state.phase === "REVEAL" && state.auto_run && state.auto_next_at) {
    const at = new Date(state.auto_next_at).getTime();
    return { key: `r:${state.active_question_id}:${at}`, at: at + TICK_DELAY_MS };
  }
  return null;
}

/** True when `next` is an older write of the same game than `current` (a late poll or event). */
export function isOlderRow(next: Pick<PublicStateRow, "id" | "version"> | null, current: Pick<PublicStateRow, "id" | "version"> | null): boolean {
  if (!next || !current || next.id !== current.id) return false;
  return typeof next.version === "number" && typeof current.version === "number" && next.version < current.version;
}

const isNotFound = (err: unknown) => err instanceof ApiError && err.status === 404;

type TickRecord = { attempts: number; nextAt: number; inFlight: boolean; done: boolean };

export function useGameLive(options: UseGameLiveOptions): UseGameLiveResult {
  const { code, role, gameId } = options;
  const token = role === "player" ? (options.token ?? null) : null;
  const client = useRealtimeClient();
  const { now, offsetMs } = useServerClock();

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
  const gameKey = `${code}|${gameId ?? ""}`;
  const [goneGame, setGoneGame] = useState<string | null>(null);
  const gameGone = goneGame === gameKey;

  const kinds = useMemo<Kind[]>(() => {
    if (role === "admin") return ["public", "leaderboard", "votes", "game"];
    return token && !playerGone ? ["public", "leaderboard", "me"] : ["public", "leaderboard"];
  }, [role, token, playerGone]);

  // Everything below is tagged with the session key so state from a previous code/token never
  // leaks into the current one (and no effect has to reset state synchronously).
  const sessionKey = `${code}|${role}|${gameId ?? ""}|${token ?? ""}|${kinds.join(",")}`;
  const [statuses, setStatuses] = useState<{ key: string; map: Partial<Record<Kind, SubStatus>> }>({ key: "", map: {} });
  const [graceKey, setGraceKey] = useState("");
  const [pollState, setPollState] = useState<{ key: string; ok: boolean }>({ key: "", ok: true });

  const currentStatuses = statuses.key === sessionKey ? statuses.map : {};
  const allLive = kinds.every((k) => currentStatuses[k] === "live");
  const anyError = kinds.some((k) => currentStatuses[k] === "error");
  const shouldPoll = !gameGone && !allLive && (anyError || graceKey === sessionKey);
  // Read by the poller (outside render) to leave live kinds alone.
  const liveKinds = useRef<Partial<Record<Kind, SubStatus>>>({});
  useEffect(() => {
    liveKinds.current = currentStatuses;
  });

  /** Applies a public row (live or polled) unless it's older than the one we have. */
  const withPublic = (prev: Data, next: PublicStateRow | null): Data => {
    if (isOlderRow(next, prev.state)) return prev;
    return { ...prev, state: next, loaded: true };
  };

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

    let closed = false;
    const disposers = new Map<Kind, () => void>();
    const retryTimers = new Map<Kind, ReturnType<typeof setTimeout>>();
    const latest = new Map<Kind, SubStatus>();

    // Re-open ONE errored subscription after a pause; the others keep running.
    const scheduleRetry = (kind: Kind) => {
      if (closed || retryTimers.has(kind)) return;
      retryTimers.set(
        kind,
        setTimeout(() => {
          retryTimers.delete(kind);
          if (closed || latest.get(kind) !== "error") return;
          latest.set(kind, "connecting");
          setStatus(kind, "connecting");
          open(kind);
        }, RESUBSCRIBE_MS),
      );
    };
    const fail = (kind: Kind) => {
      latest.set(kind, "error");
      setStatus(kind, "error");
      scheduleRetry(kind);
    };

    function open(kind: Kind) {
      disposers.get(kind)?.();
      disposers.set(
        kind,
        openLiveQuery<unknown>(client, fetchSealed(kind), {
          onStatus: (s) => {
            latest.set(kind, s);
            setStatus(kind, s);
            if (s === "error") scheduleRetry(kind);
          },
          onFatal: (err) => {
            if (kind === "me" && token && !isNotFound(err)) setGoneToken(token);
            else if (isNotFound(err)) {
              setGoneGame(gameKey);
              fail(kind);
            } else fail(kind);
          },
          onData: (rows) => {
            setData((prev) => {
              switch (kind) {
                case "public":
                  return withPublic(prev, (rows[0] as PublicStateRow) ?? null);
                case "leaderboard":
                  return { ...prev, leaderboard: rows as LeaderboardRow[] };
                case "votes":
                  return { ...prev, votes: rows as VoteRow[] };
                case "game": {
                  const next = (rows[0] as AdminGameRow) ?? null;
                  return isOlderRow(next, prev.adminGame) ? prev : { ...prev, adminGame: next };
                }
                case "me":
                  return { ...prev, me: (rows[0] as MeRow) ?? null };
              }
            });
            if (kind === "public") setGoneGame((g) => (rows.length === 0 ? gameKey : g === gameKey ? null : g));
            if (kind === "me" && rows.length === 0 && token) setGoneToken(token);
          },
        }),
      );
    }

    kinds.forEach(open);
    return () => {
      closed = true;
      retryTimers.forEach(clearTimeout);
      disposers.forEach((d) => d());
    };
    // sessionKey covers code/role/gameId/token/kinds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, sessionKey]);

  // --- Fallback: start polling if not live within 5 s ------------------------------------------
  useEffect(() => {
    const key = sessionKey;
    const t = setTimeout(() => setGraceKey(key), FALLBACK_AFTER_MS);
    return () => clearTimeout(t);
  }, [sessionKey]);

  // --- First paint + polling ------------------------------------------------------------------
  const pollKey = shouldPoll ? `poll|${sessionKey}` : gameGone ? `gone|${sessionKey}` : `once|${code}|${role}|${gameId ?? ""}|${token ?? ""}`;
  useEffect(() => {
    if (gameGone) return;
    const key = sessionKey;
    const controller = new AbortController();
    let inFlight = false;
    const notLive = (kind: Kind) => liveKinds.current[kind] !== "live";
    const pollOnce = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        if (role === "admin") {
          if (!gameId) return;
          const res = await getAdminState(gameId, controller.signal);
          setData((prev) => {
            let next = withPublic(prev, res.public);
            if (notLive("leaderboard")) next = { ...next, leaderboard: res.leaderboard };
            if (notLive("votes")) next = { ...next, votes: res.votes };
            const g = reviveAdminGame(res.game);
            if (!isOlderRow(g, next.adminGame)) next = { ...next, adminGame: g };
            return { ...next, loaded: true };
          });
        } else {
          const res = await getGameState(code, token, controller.signal);
          setData((prev) => {
            let next = withPublic(prev, res.public);
            if (notLive("leaderboard")) next = { ...next, leaderboard: res.leaderboard };
            if (notLive("me")) next = { ...next, me: res.me };
            return { ...next, loaded: true };
          });
          if (token && res.me === null) setGoneToken(token);
        }
        setGoneGame((g) => (g === gameKey ? null : g));
        setPollState((p) => (p.key === key && p.ok ? p : { key, ok: true }));
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (isNotFound(err)) {
          setGoneGame(gameKey);
          setData((prev) => ({ ...prev, state: null, loaded: true }));
          return;
        }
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

  // --- Tick per deadline ---------------------------------------------------------------------
  // One record per deadline key survives effect re-runs, so a re-schedule (clock sync, re-render)
  // neither double-fires nor forgets a pending retry.
  const ticks = useRef(new Map<string, TickRecord>());
  const [tickNonce, setTickNonce] = useState(0);
  const deadline = useMemo(() => (gameGone ? null : tickDeadline(data.state, role)), [data.state, role, gameGone]);
  const deadlineKey = deadline?.key;
  const deadlineAt = deadline?.at;
  useEffect(() => {
    if (!deadlineKey || deadlineAt === undefined) return;
    let rec = ticks.current.get(deadlineKey);
    if (!rec) {
      const jitter = role === "player" ? Math.floor(Math.random() * 400) : 0;
      rec = { attempts: 0, nextAt: deadlineAt + jitter, inFlight: false, done: false };
      ticks.current.set(deadlineKey, rec);
      // Keep the map small: old deadlines never come back.
      if (ticks.current.size > 16) ticks.current.delete(ticks.current.keys().next().value!);
    }
    if (rec.done || rec.inFlight || rec.attempts >= TICK_MAX_ATTEMPTS) return;
    const r = rec;
    const timer = setTimeout(async () => {
      r.inFlight = true;
      r.attempts += 1;
      try {
        const res = await requestTick(code);
        // advanced:false while this deadline is still current: our clock ran early, or another
        // caller holds the lock and is advancing. Re-check shortly (the deadline changes if it did).
        r.done = res.advanced;
      } catch (err) {
        if (isNotFound(err)) {
          r.done = true;
          setGoneGame(gameKey);
        }
      } finally {
        r.inFlight = false;
        if (!r.done) r.nextAt = serverNow() + TICK_RETRY_MS * r.attempts;
        setTickNonce((n) => n + 1);
      }
    }, Math.max(0, rec.nextAt - now()));
    return () => clearTimeout(timer);
    // offsetMs: re-schedule against the corrected clock once it syncs. tickNonce: after an attempt.
  }, [deadlineKey, deadlineAt, code, role, now, offsetMs, tickNonce, gameKey]);

  // --- Heartbeat ------------------------------------------------------------------------------
  useEffect(() => {
    if (role !== "player" || !token || playerGone || gameGone) return;
    const beat = () =>
      sendHeartbeat(code, token).catch((err) => {
        if (err instanceof ApiError && err.status === 401) setGoneToken(token);
      });
    void beat();
    const interval = setInterval(beat, HEARTBEAT_MS);
    // A phone coming back from the lock screen says so at once (a running question then waits for it).
    const onVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [role, token, code, playerGone, gameGone]);

  const useFinale = data.state ? usesFinaleScore(data.state.public_settings, data.state.phase, data.state.current_round) : false;
  const leaderboard = useMemo(() => rankPlayers(data.leaderboard, { useFinaleScore: useFinale }), [data.leaderboard, useFinale]);

  const pollOk = pollState.key === sessionKey ? pollState.ok : true;
  const status: LiveStatus = allLive ? "live" : shouldPoll ? (pollOk ? "polling" : "error") : "connecting";

  return {
    state: gameGone ? null : data.state,
    leaderboard,
    me: playerGone ? null : data.me,
    ...(role === "admin" ? { votes: data.votes, adminGame: data.adminGame } : {}),
    status,
    now,
    playerGone,
    gameGone,
    loaded: data.loaded,
  };
}
