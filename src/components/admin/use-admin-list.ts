"use client";

import type { SealedLiveQuery } from "@neon/realtime/client";
// @neon/realtime-react ships without a "use client" directive: import it only from client modules.
import { useRealtimeClient } from "@neon/realtime-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { openLiveQuery } from "@/hooks/useGameLive";
import { apiFetch } from "@/lib/client/api";

/**
 * One extra admin live list beside useGameLive (which covers public/leaderboard/votes/game):
 * `questions` or `presence`. Subscribes to the sealed admin query, and falls back to calling
 * `fetchRows` every `pollMs` while the subscription isn't live (after 5 s, or on error).
 * `refresh()` fetches once now (after a mutation, so the screen never waits on Realtime).
 */
export function useAdminLiveList<Row>(
  gameId: string,
  kind: "questions" | "presence",
  fetchRows: () => Promise<Row[]>,
  { pollMs = 4_000, initial }: { pollMs?: number; initial?: Row[] } = {},
) {
  const client = useRealtimeClient();
  const [rows, setRows] = useState<Row[]>(initial ?? []);
  const [loaded, setLoaded] = useState(initial !== undefined);
  const [live, setLive] = useState(false);
  const [graceOver, setGraceOver] = useState(false);
  const fetchRef = useRef(fetchRows);
  useEffect(() => {
    fetchRef.current = fetchRows;
  });

  const refresh = useCallback(async () => {
    try {
      const next = await fetchRef.current();
      setRows(next);
      setLoaded(true);
    } catch {
      // Keep what is on screen; the caller's action already toasted its own error.
    }
  }, []);

  useEffect(() => {
    const dispose = openLiveQuery<Row>(
      client,
      () => apiFetch<SealedLiveQuery<Row>>(`/api/admin/games/${gameId}/live`, { method: "POST", body: { kind } }),
      {
        onData: (data) => {
          setRows([...data]);
          setLoaded(true);
        },
        onStatus: (s) => setLive(s === "live"),
        onFatal: () => setLive(false),
      },
    );
    const t = setTimeout(() => setGraceOver(true), 5_000);
    return () => {
      clearTimeout(t);
      dispose();
    };
  }, [client, gameId, kind]);

  // First load straight away (Realtime's first snapshot can take a moment), then poll while not live.
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (live || !graceOver) return;
    const t = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(t);
  }, [live, graceOver, pollMs, refresh]);

  return { rows, loaded, live, refresh };
}
