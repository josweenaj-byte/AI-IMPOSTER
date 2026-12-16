"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { RealtimeRoot } from "@/components/live/RealtimeRoot";
import { Chip } from "@/components/ui";
import { useGameLive, type UseGameLiveResult } from "@/hooks/useGameLive";
import { cn } from "@/lib/cn";
import { getAdminState, listQuestions } from "@/lib/client/api";
import { normalizeSettings, PRESENCE_WINDOW_MS } from "@/lib/game/rules";
import type { AdminGameRow, AdminQuestionRow, PresenceRow } from "@/lib/game/types";
import { adminCard, adminLabel, adminPoster, adminPress } from "./admin-ui";
import { CopyButton } from "./controls";
import { PhaseChip } from "./phase-chip";
import { useAdminLiveList } from "./use-admin-list";

type GameConsoleValue = {
  gameId: string;
  /** The freshest full admin row: live `game` query, else the server-rendered one. */
  game: AdminGameRow;
  live: UseGameLiveResult;
  questions: AdminQuestionRow[];
  questionsLoaded: boolean;
  refreshQuestions: () => Promise<void>;
  /** Player id → last heartbeat (epoch ms). */
  lastSeen: ReadonlyMap<string, number>;
  isOnline: (playerId: string) => boolean;
  /** A clock that ticks every 5 s, for "online" and "seen … ago". */
  clock: number;
};

const GameConsoleContext = createContext<GameConsoleValue | null>(null);

export function useGameConsole(): GameConsoleValue {
  const v = use(GameConsoleContext);
  if (!v) throw new Error("useGameConsole must be used inside <GameConsole>");
  return v;
}

/**
 * The frame of one game: one Realtime client and ONE useGameLive for all four tabs (the layout
 * persists across tab changes, so subscriptions survive), plus the question bank and presence.
 */
export function GameConsole({
  realtimeUrl,
  initialGame,
  children,
}: {
  realtimeUrl: string;
  initialGame: AdminGameRow;
  children: React.ReactNode;
}) {
  return (
    <RealtimeRoot url={realtimeUrl}>
      <GameConsoleInner initialGame={initialGame}>{children}</GameConsoleInner>
    </RealtimeRoot>
  );
}

function GameConsoleInner({ initialGame, children }: { initialGame: AdminGameRow; children: React.ReactNode }) {
  const gameId = initialGame.id;
  const live = useGameLive({ code: initialGame.code, role: "admin", gameId, initial: { state: initialGame } });
  const row = live.adminGame ?? initialGame;
  // Settings are jsonb: normalise once so every tab reads complete, clamped values.
  const game = useMemo(() => ({ ...row, settings: normalizeSettings(row.settings) }), [row]);

  const fetchQuestions = useCallback(() => listQuestions(gameId), [gameId]);
  const fetchPresence = useCallback(async () => (await getAdminState(gameId)).presence, [gameId]);
  const questions = useAdminLiveList<AdminQuestionRow>(gameId, "questions", fetchQuestions, { pollMs: 6_000 });
  const presence = useAdminLiveList<PresenceRow>(gameId, "presence", fetchPresence, { pollMs: 5_000 });

  const { now } = live;
  const [clock, setClock] = useState(() => now());
  useEffect(() => {
    const t = setInterval(() => setClock(now()), 5_000);
    return () => clearInterval(t);
  }, [now]);

  const lastSeen = useMemo(
    () => new Map(presence.rows.map((p) => [p.player_id, new Date(p.last_seen_at).getTime()])),
    [presence.rows],
  );
  // A heartbeat landing between clock ticks counts at once (seen "in the future" of the clock).
  const isOnline = useCallback(
    (playerId: string) => {
      const seen = lastSeen.get(playerId);
      return seen !== undefined && clock - seen < PRESENCE_WINDOW_MS;
    },
    [lastSeen, clock],
  );

  const value = useMemo<GameConsoleValue>(
    () => ({
      gameId,
      game,
      live,
      questions: questions.rows,
      questionsLoaded: questions.loaded,
      refreshQuestions: questions.refresh,
      lastSeen,
      isOnline,
      clock,
    }),
    [gameId, game, live, questions.rows, questions.loaded, questions.refresh, lastSeen, isOnline, clock],
  );

  return (
    <GameConsoleContext value={value}>
      <ConsoleHeader />
      <div className="mt-6 lg:mt-8">{children}</div>
    </GameConsoleContext>
  );
}

const TABS = [
  { key: "live", label: "Live", href: "" },
  { key: "questions", label: "Questions", href: "/questions" },
  { key: "players", label: "Players", href: "/players" },
  { key: "settings", label: "Settings", href: "/settings" },
] as const;

function ConsoleHeader() {
  const { game, live, questions, gameId } = useGameConsole();
  const pathname = usePathname();
  const base = `/admin/games/${gameId}`;
  const current = TABS.find((t) => t.href && pathname.startsWith(base + t.href))?.key ?? "live";
  const counts: Partial<Record<(typeof TABS)[number]["key"], number>> = {
    questions: questions.length,
    players: live.leaderboard.length || game.player_count,
  };

  return (
    <header className="pt-2">
      <Link
        href="/admin"
        className={cn(
          adminPress,
          "inline-flex h-9 items-center gap-1 rounded-full border border-ink/[0.06] bg-white pl-2 pr-3.5 text-[0.8125rem] font-semibold text-ink shadow-[0_1px_2px_rgb(10_10_10/0.05)] hover:border-ink/25",
        )}
      >
        <ChevronLeft aria-hidden className="size-4" strokeWidth={2.2} />
        All games
      </Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <PhaseChip phase={game.phase} round={game.current_round} />
            {game.rehearsal && <Chip tone="pink">Rehearsal</Chip>}
            {live.status !== "live" && (
              <Chip tone="reconnecting" announce>
                {live.status === "connecting" ? "Connecting" : live.status === "polling" ? "Reconnecting" : "Offline, retrying"}
              </Chip>
            )}
          </div>
          <h1 className={cn(adminPoster, "mt-4 break-words text-[2.5rem] text-ink sm:text-[3.25rem]")}>{game.name}</h1>
        </div>
        <JoinLinks code={game.code} />
      </div>

      <nav aria-label="Game sections" className="mt-7">
        <ul className="flex w-full max-w-full gap-0.5 overflow-x-auto rounded-full sm:w-fit sm:gap-1 border border-ink/[0.05] bg-white p-1 shadow-[0_1px_2px_rgb(10_10_10/0.04)] [scrollbar-width:none]">
          {TABS.map((t) => {
            const on = t.key === current;
            const count = counts[t.key];
            return (
              <li key={t.key} className="flex-1 shrink-0 sm:flex-none">
                <Link
                  href={base + t.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    adminLabel,
                    adminPress,
                    "flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 max-[400px]:px-2 max-[400px]:tracking-[0.08em] sm:gap-2 sm:px-5",
                    on ? "bg-ink text-white" : "text-ink/60 hover:bg-paper-dim hover:text-ink",
                  )}
                >
                  {t.label}
                  {count !== undefined && (
                    <span className={cn("font-pixel text-[0.8125rem] tracking-normal", on ? "text-pink" : "text-ink/45")}>{count}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}

/** The join code (an ink tile) and the two links hosts hand out: players (/play) and the projector (/screen). */
function JoinLinks({ code }: { code: string }) {
  const links = [
    { label: "Players", path: `/play/${code}` },
    { label: "Projector", path: `/screen/${code}` },
  ];
  return (
    <div className="flex flex-wrap items-stretch gap-2.5 max-sm:w-full max-sm:flex-col">
      <div className="flex items-center justify-between gap-3 rounded-[22px] bg-ink py-2.5 pl-5 pr-2.5 text-white shadow-[0_18px_36px_-24px_rgb(10_10_10/0.7)]">
        <div>
          <p className={cn(adminLabel, "text-white/70")}>Join code</p>
          <p className="mt-2 font-pixel text-[1.625rem] leading-none tracking-[0.14em]">{code}</p>
        </div>
        <CopyButton value={code} label="Copy join code" className="bg-white/10 text-white ring-white/15 hover:ring-white/40" />
      </div>
      {links.map((l) => (
        <div key={l.path} className={cn(adminCard, "flex items-center justify-between gap-2 rounded-[22px] py-2.5 pl-5 pr-2.5")}>
          <div className="min-w-0">
            <p className={cn(adminLabel, "text-ink/60")}>{l.label}</p>
            <a
              href={l.path}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-none text-ink underline-offset-4 hover:underline"
            >
              {l.path}
              <ExternalLink aria-hidden className="size-3.5 text-ink/60" strokeWidth={2.2} />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
          <CopyButton value={() => window.location.origin + l.path} label={`Copy ${l.label.toLowerCase()} link`} />
        </div>
      ))}
    </div>
  );
}
