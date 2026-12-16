"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Images, Radio, SlidersHorizontal, UsersRound } from "lucide-react";
import { RealtimeRoot } from "@/components/live/RealtimeRoot";
import { Chip } from "@/components/ui";
import { useGameLive, type UseGameLiveResult } from "@/hooks/useGameLive";
import { cn } from "@/lib/cn";
import { getAdminState, listQuestions } from "@/lib/client/api";
import { normalizeSettings, PRESENCE_WINDOW_MS } from "@/lib/game/rules";
import type { AdminGameRow, AdminQuestionRow, PresenceRow } from "@/lib/game/types";
import { BAR_SLOT_ID } from "./admin-shell";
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
  { key: "live", label: "Live", href: "", icon: Radio },
  { key: "questions", label: "Questions", href: "/questions", icon: Images },
  { key: "players", label: "Players", href: "/players", icon: UsersRound },
  { key: "settings", label: "Settings", href: "/settings", icon: SlidersHorizontal },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/** What the host is looking at, one line under the name. */
const PHASE_LINE: Record<AdminGameRow["phase"], string> = {
  LOBBY: "Waiting in the lobby. Start a round when the room is ready.",
  QUESTION: "A question is on the projector right now.",
  REVEAL: "The answer is up on the projector.",
  LEADERBOARD: "The leaderboard is on the projector.",
  QUALIFICATION: "Picking the finalists for the last round.",
  FINALE_PODIUM: "The podium is up. That's the game.",
};

function ConsoleHeader() {
  const { game, live, questions, gameId } = useGameConsole();
  const pathname = usePathname();
  const base = `/admin/games/${gameId}`;
  const current: TabKey = TABS.find((t) => t.href && pathname.startsWith(base + t.href))?.key ?? "live";
  const players = live.leaderboard.length || game.player_count;
  const counts: Partial<Record<TabKey, number>> = { questions: questions.length, players };
  const played = game.completed_question_ids.length;

  return (
    <>
      <LiveStatus status={live.status} />
      <section aria-labelledby="game-title" className={cn(adminCard, "grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_25rem]")}>
        <div className="flex min-w-0 flex-col p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <PhaseChip phase={game.phase} round={game.current_round} />
            {game.rehearsal && <Chip tone="pink">Rehearsal</Chip>}
          </div>
          <h1 id="game-title" className={cn(adminPoster, "mt-5 break-words text-[2.5rem] text-ink sm:text-[3.5rem]")}>
            {game.name}
          </h1>
          <p className="mt-3 max-w-[52ch] text-[0.9375rem] leading-relaxed text-ink/70">{PHASE_LINE[game.phase]}</p>
          <dl className="mt-auto grid grid-cols-3 gap-3 pt-7">
            <Stat label="Questions" value={questions.length} href={`${base}/questions`} />
            <Stat label="Players" value={players} href={`${base}/players`} />
            <Stat label="Played" value={played} suffix={questions.length ? `/${questions.length}` : undefined} />
          </dl>
        </div>
        <JoinPanel code={game.code} />
      </section>

      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center pb-[env(safe-area-inset-bottom)] sm:bottom-5 lg:bottom-6">
        <div className="pointer-events-auto">
          <Dock base={base} current={current} counts={counts} />
        </div>
      </div>
    </>
  );
}

/**
 * One figure on the game card: a tiny caps label over a big pixel number. A figure with a page
 * (questions, players) is also a link to it, laid over the whole box so the list stays a list.
 */
function Stat({ label, value, suffix, href }: { label: string; value: number; suffix?: string; href?: string }) {
  return (
    <div className={cn("relative rounded-[20px] bg-mist px-4 py-3.5 ring-1 ring-inset ring-ink/[0.04]", href && "transition-shadow hover:ring-ink/15")}>
      <dt className={cn(adminLabel, "text-ink/60")}>{label}</dt>
      <dd className="mt-3 font-pixel text-[1.75rem] leading-none text-ink sm:text-[2rem]">
        {value}
        {suffix && <span className="text-[1rem] text-ink/60">{suffix}</span>}
        {/* Inside the <dd> (a <dl> group holds only dt and dd), positioned over the whole box. */}
        {href && (
          <Link href={href} className={cn(adminPress, "absolute inset-0 rounded-[20px]")}>
            <span className="sr-only">Open {label.toLowerCase()}</span>
          </Link>
        )}
      </dd>
    </div>
  );
}

/**
 * The game's sections as H4C's floating dock: an ink pill of round icon buttons, the current one a
 * pink circle with a soft glow. Each names itself above on hover and keyboard focus, and to screen
 * readers (with its count). Fixed at the foot of the screen at every width.
 */
function Dock({ base, current, counts }: { base: string; current: TabKey; counts: Partial<Record<TabKey, number>> }) {
  return (
    <nav aria-label="Game sections" className="max-w-[calc(100vw-1.5rem)]">
      <ul className="flex items-center gap-1 rounded-full bg-ink p-1.5 shadow-[0_18px_40px_-14px_rgb(10_10_10/0.55),0_2px_6px_rgb(10_10_10/0.18)] sm:gap-1.5 lg:p-2">
        {TABS.map((t) => {
          const on = t.key === current;
          const Icon = t.icon;
          const n = counts[t.key];
          const label = n !== undefined ? `${t.label}, ${n}` : t.label;
          return (
            <li key={t.key} className="flex items-center">
              <Link
                href={base + t.href}
                aria-current={on ? "page" : undefined}
                aria-label={label}
                className={cn(
                  "group relative grid size-12 shrink-0 place-items-center rounded-full transition-[background-color,color,transform,box-shadow] duration-200 ease-out active:scale-[0.92] motion-reduce:active:scale-100 sm:size-14 lg:size-[60px]",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  on
                    ? "bg-pink text-ink shadow-[0_6px_20px_-4px_rgb(251_135_208/0.7),inset_0_1px_0_rgb(255_255_255/0.35)]"
                    : "text-white/60 hover:bg-white/[0.09] hover:text-white active:bg-white/[0.14]",
                )}
              >
                <Icon aria-hidden strokeWidth={on ? 2.1 : 1.8} className="size-[22px] sm:size-6" />
                {n !== undefined && n > 0 && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold leading-none tabular-nums ring-2 sm:right-0.5 sm:top-0.5",
                      on ? "bg-ink text-white ring-pink" : "bg-white text-ink ring-ink",
                    )}
                  >
                    {n > 99 ? "99+" : n}
                  </span>
                )}
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-[calc(100%+14px)] left-1/2 z-50 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-[0_8px_20px_-8px_rgb(10_10_10/0.6)] transition-[opacity,translate] duration-150 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
                >
                  {t.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The connection, as H4C's live pill, placed in the navbar's right side through a portal: a pink
 * dot and "Live" when Realtime is up, amber "Reconnecting" while it falls back to polling.
 */
const noSubscribe = () => () => {};

function LiveStatus({ status }: { status: UseGameLiveResult["status"] }) {
  // The slot is in the shell, already in the DOM by the time this hydrates; null on the server.
  const slot = useSyncExternalStore(
    noSubscribe,
    () => document.getElementById(BAR_SLOT_ID),
    () => null,
  );
  const ok = status === "live";
  const text = ok ? "Live" : status === "connecting" ? "Connecting" : status === "polling" ? "Reconnecting" : "Offline, retrying";
  const pill = (
    <span
      role="status"
      className="flex size-11 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-white text-xs font-semibold text-ink/70 shadow-[0_1px_2px_rgb(10_10_10/0.04)] sm:size-auto sm:min-h-9 sm:px-3.5"
    >
      <span aria-hidden className="relative grid size-2 place-items-center">
        {ok && <span className="absolute inset-0 rounded-full bg-pink motion-safe:animate-ping" />}
        <span className={cn("relative size-2 rounded-full", ok ? "bg-pink" : "bg-[#f5a524]")} />
      </span>
      {/* A phone keeps the dot alone, so the brand's name fits beside it. */}
      <span className="max-sm:sr-only">{text}</span>
    </span>
  );
  return slot ? createPortal(pill, slot) : null;
}

/** The join code big on ink, and the two links hosts hand out: players (/play) and the projector (/screen). */
function JoinPanel({ code }: { code: string }) {
  const links = [
    { label: "Players join at", path: `/play/${code}`, name: "players" },
    { label: "Projector", path: `/screen/${code}`, name: "projector" },
  ];
  return (
    <div className="flex flex-col gap-5 bg-ink p-6 text-white sm:p-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={cn(adminLabel, "flex items-center gap-2 text-white/70")}>
            <span aria-hidden className="size-1.5 rounded-full bg-pink" />
            Join code
          </p>
          <p className="mt-4 font-pixel text-[2.75rem] leading-none tracking-[0.12em] sm:text-[3.25rem]">{code}</p>
        </div>
        <CopyButton value={code} label="Copy join code" className="bg-white/10 text-white ring-white/15 hover:ring-white/40" />
      </div>
      <ul className="mt-auto flex flex-col gap-2">
        {links.map((l) => (
          <li key={l.path} className="flex items-center justify-between gap-2 rounded-[18px] bg-white/[0.07] py-2 pl-4 pr-2 ring-1 ring-inset ring-white/10">
            <div className="min-w-0">
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-white/60">{l.label}</p>
              <a
                href={l.path}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 truncate text-[0.875rem] font-semibold text-white underline-offset-4 hover:underline"
              >
                {l.path}
                <ExternalLink aria-hidden className="size-3.5 text-white/60" strokeWidth={2.2} />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
            <CopyButton
              value={() => window.location.origin + l.path}
              label={`Copy ${l.name} link`}
              className="bg-white/10 text-white ring-white/15 hover:ring-white/40"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
