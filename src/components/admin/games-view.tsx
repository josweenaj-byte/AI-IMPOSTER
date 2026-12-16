"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Images, Layers, MonitorPlay, Radio, Trash2, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, Chip, Field } from "@/components/ui";
import { cn } from "@/lib/cn";
import { copyQuestions, createGame, deleteGame, listGames, type GameSummary } from "@/lib/client/api";
import type { Phase } from "@/lib/game/types";
import { adminCard, adminLabel, adminLift, adminPoster, adminPress, TILE_TONE, type TileTone } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { CopyButton, Toggle } from "./controls";
import { ago, plural } from "./format";
import { PhaseChip } from "./phase-chip";
import { Select } from "./select";
import { errorMessage } from "./use-action";

const EASE = [0.16, 1, 0.3, 1] as const;

type Filter = "all" | "events" | "rehearsals";
const FILTERS: { key: Filter; label: string; match: (g: GameSummary) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "events", label: "Events", match: (g) => !g.rehearsal },
  { key: "rehearsals", label: "Rehearsals", match: (g) => g.rehearsal },
];

/** The script line beside the spotlight game's name: where that game stands right now. */
const SPOTLIGHT_LINE: Record<Phase, (round: number) => string> = {
  LOBBY: () => "waiting in the lobby.",
  QUESTION: (r) => `round ${r} is live.`,
  REVEAL: (r) => `revealing round ${r}.`,
  LEADERBOARD: () => "showing the standings.",
  QUALIFICATION: () => "picking the finalists.",
  FINALE_PODIUM: () => "the podium is up.",
};

/**
 * The game the host most likely wants: a running event, else the newest event, else a running
 * rehearsal, else the newest game. Events come first so a rehearsal left on its leaderboard never
 * hides the real game.
 */
function spotlightOf(games: GameSummary[]): GameSummary | null {
  const running = (g: GameSummary) => g.phase !== "LOBBY";
  return (
    games.find((g) => !g.rehearsal && running(g)) ??
    games.find((g) => !g.rehearsal) ??
    games.find(running) ??
    games[0] ??
    null
  );
}

/**
 * /admin, in the BeachHack admins' style (H4C hfc_reg, site-v2): the page title with its count in
 * a pink pill, a blue spotlight banner for the game that matters now, four stat tiles, then every
 * game as a round white card (filterable: all, events, rehearsals) beside the "New game" card. A
 * card opens its game; the bin asks first. Creating can copy another game's question bank, then
 * opens the new game (its Questions tab when the bank is empty, else Live).
 */
export function GamesView({ initial, now: serverNow }: { initial: GameSummary[]; now: number }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [games, setGames] = useState(initial);
  const [now, setNow] = useState(serverNow);
  const [filter, setFilter] = useState<Filter>("all");
  const [toDelete, setToDelete] = useState<GameSummary | null>(null);

  const refresh = useCallback(async () => {
    try {
      setGames(await listGames());
      setNow(Date.now());
    } catch {
      // Quiet: the list on screen stays; actions toast their own errors.
    }
  }, []);

  // Keep counts fresh while the page is open (players joining another game, say).
  useEffect(() => {
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const spotlight = spotlightOf(games);
  const shown = useMemo(() => games.filter(FILTERS.find((f) => f.key === filter)!.match), [games, filter]);
  const totals = useMemo(
    () => ({
      running: games.filter((g) => g.phase !== "LOBBY").length,
      players: games.reduce((n, g) => n + g.player_count, 0),
      questions: games.reduce((n, g) => n + g.question_count, 0),
    }),
    [games],
  );

  const rise = (i: number) =>
    reduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
      : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, ease: EASE, delay: 0.05 * i } };

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      {/* Title row */}
      <motion.header {...rise(0)} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2">
        <div className="min-w-0">
          <h1 id="games-title" className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
            <span className={cn(adminPoster, "text-[2.75rem] text-ink sm:text-[3.5rem]")}>Your games</span>
            <span className="inline-grid h-10 min-w-10 place-items-center rounded-full bg-pink px-3 font-pixel text-[1.25rem] leading-none text-ink">
              <span className="sr-only">, </span>
              {games.length}
            </span>
          </h1>
          <p className="mt-3 max-w-[62ch] text-[0.9375rem] leading-relaxed text-ink/65 sm:text-base">
            One game per session. Rehearsals are for practice runs before the real thing.
          </p>
        </div>
      </motion.header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_25rem] xl:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          {spotlight && (
            <motion.div {...rise(1)}>
              <Spotlight game={spotlight} />
            </motion.div>
          )}

          {games.length > 0 && (
            <motion.ul {...rise(2)} aria-label="Totals" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Tile tone="ink" icon={Layers} value={games.length} label={games.length === 1 ? "Game" : "Games"} />
              <Tile tone="pink" icon={Radio} value={totals.running} label="Running now" />
              <Tile tone="blue" icon={Users} value={totals.players} label={totals.players === 1 ? "Player" : "Players"} />
              <Tile tone="white" icon={Images} value={totals.questions} label={totals.questions === 1 ? "Question" : "Questions"} />
            </motion.ul>
          )}

          <motion.section {...rise(3)} aria-labelledby="list-title" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="list-title" className={cn(adminLabel, "text-ink")}>
                {plural(shown.length, "game")}
              </h2>
              {games.length > 0 && <FilterPills value={filter} onChange={setFilter} games={games} />}
            </div>

            {games.length === 0 ? (
              <EmptyState title="No games yet" body="Create the first one with “New game”. Give it a name and you get a join code." />
            ) : shown.length === 0 ? (
              <EmptyState
                title={filter === "rehearsals" ? "No rehearsals" : "No events yet"}
                body={filter === "rehearsals" ? "Turn on Rehearsal when you create a game to practise first." : "Every game so far is a rehearsal."}
              />
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {shown.map((g) => (
                    <motion.li
                      key={g.id}
                      layout={!reduce}
                      initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
                      transition={{ duration: 0.35, ease: EASE }}
                      className="min-w-0"
                    >
                      <GameCard game={g} now={now} onDelete={() => setToDelete(g)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </motion.section>
        </div>

        <motion.div {...rise(2)}>
          <NewGameCard
            games={games}
            onCreated={(href) => {
              void refresh();
              router.push(href);
            }}
          />
        </motion.div>
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={toDelete ? `Delete “${toDelete.name}”?` : "Delete game?"}
        description={
          toDelete && (
            <>
              Its {plural(toDelete.question_count, "question")}, {plural(toDelete.player_count, "player")} and every answer go with
              it. This can&apos;t be undone.
            </>
          )
        }
        confirmLabel="Delete game"
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await deleteGame(toDelete.id);
            setGames((list) => list.filter((g) => g.id !== toDelete.id));
            toast.success(`Deleted “${toDelete.name}”`);
          } catch (err) {
            toast.error(errorMessage(err));
            return false;
          }
        }}
      />
    </div>
  );
}

/** The blue banner, as H4C's "45 TO REVIEW": the game's name in heavy caps, a script line, the next steps as pills. */
function Spotlight({ game }: { game: GameSummary }) {
  const empty = game.question_count === 0;
  const live = game.phase !== "LOBBY";
  return (
    <section aria-labelledby="spotlight-title" className="relative overflow-hidden rounded-[28px] bg-blue p-6 text-white sm:p-8 lg:p-10">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn(adminLabel, "inline-flex items-center gap-2 text-white/85")}>
          {live ? (
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inset-0 animate-live rounded-full bg-pink motion-reduce:animate-none" />
              <span className="relative size-2 rounded-full bg-pink" />
            </span>
          ) : (
            <span aria-hidden className="size-2 rounded-full bg-white/70" />
          )}
          {live ? "Running now" : game.rehearsal ? "Up next · Rehearsal" : "Up next"}
        </span>
      </div>

      <h2 id="spotlight-title" className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className={cn(adminPoster, "min-w-0 break-words text-[2.5rem] sm:text-[3.75rem] lg:text-[4.5rem]")}>{game.name}</span>
        <span className="font-script text-[1.75rem] font-normal leading-none text-pink-soft sm:text-[2.25rem]">
          {SPOTLIGHT_LINE[game.phase](game.current_round)}
        </span>
      </h2>

      <p className="mt-4 max-w-[52ch] text-[0.9375rem] leading-relaxed text-white/90 sm:text-base">
        {empty ? (
          <>No questions yet. Add them before the room opens.</>
        ) : (
          <>
            {plural(game.question_count, "question")} across four rounds · {plural(game.player_count, "player")} in the room. Put the projector
            up, then run it from the console.
          </>
        )}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:mt-8 sm:gap-3">
        <Link
          href={empty ? `/admin/games/${game.id}/questions` : `/admin/games/${game.id}`}
          className={cn(
            adminLabel,
            adminPress,
            "inline-flex h-12 items-center gap-3 rounded-full bg-white pl-5 pr-1.5 text-ink hover:bg-white/90 focus-visible:outline-white sm:h-14 sm:pl-6",
          )}
        >
          {empty ? "Add questions" : "Open console"}
          <span aria-hidden className="grid size-9 place-items-center rounded-full bg-pink text-ink sm:size-11">
            <ArrowUpRight className="size-[18px]" strokeWidth={2.3} />
          </span>
        </Link>
        <a
          href={`/screen/${game.code}`}
          target="_blank"
          rel="noopener"
          className={cn(
            adminLabel,
            adminPress,
            "inline-flex h-12 items-center gap-2.5 rounded-full border border-white/35 px-5 text-white hover:border-white hover:bg-white/10 focus-visible:outline-white sm:h-14 sm:px-6",
          )}
        >
          <MonitorPlay aria-hidden className="size-[18px]" strokeWidth={2} />
          Projector
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <span className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white/10 pl-5 pr-1.5 sm:h-14">
          <span className={cn(adminLabel, "text-white")}>Code</span>
          <span className="pl-1.5 font-pixel text-[1.25rem] leading-none tracking-[0.12em] text-white">{game.code}</span>
          <CopyButton value={game.code} label={`Copy code ${game.code}`} className="size-9 bg-white/15 text-white ring-white/30 hover:bg-white/25 hover:ring-white/60 focus-visible:outline-white" />
        </span>
      </div>
    </section>
  );
}

/** One stat, as H4C's headline tiles: an icon disc, a big figure, a caps caption. */
function Tile({ tone, icon: Icon, value, label }: { tone: TileTone; icon: LucideIcon; value: number; label: string }) {
  const t = TILE_TONE[tone];
  return (
    <li className={cn("flex min-h-[9.5rem] flex-col justify-between rounded-[24px] border p-4 sm:min-h-[11rem] sm:p-5", t.box)}>
      <span aria-hidden className={cn("grid size-10 place-items-center rounded-full", t.disc)}>
        <Icon className="size-[18px]" strokeWidth={2.1} />
      </span>
      <span>
        <span className={cn("block font-pixel text-[2.5rem] leading-none tracking-[-0.02em] tabular-nums sm:text-[3.25rem]", t.value)}>{value}</span>
        <span className={cn(adminLabel, "mt-2.5 block", t.label)}>{label}</span>
      </span>
    </li>
  );
}

/** All / Events / Rehearsals, as H4C's sort pills: a soft track with the chosen one in ink. */
function FilterPills({ value, onChange, games }: { value: Filter; onChange: (f: Filter) => void; games: GameSummary[] }) {
  return (
    <div role="group" aria-label="Show" className="flex items-center gap-1 rounded-full border border-ink/[0.05] bg-white p-1 shadow-[0_1px_2px_rgb(10_10_10/0.04)]">
      {FILTERS.map((f) => {
        const on = f.key === value;
        const n = games.filter(f.match).length;
        return (
          <button
            key={f.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(f.key)}
            className={cn(
              adminLabel,
              adminPress,
              "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 sm:px-4",
              on ? "bg-ink text-white" : "text-ink/60 hover:bg-paper-dim hover:text-ink",
            )}
          >
            {f.label}
            <span className={cn("tabular-nums", on ? "text-pink" : "text-ink/45")}>{n}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One game as a round white card. The whole card opens the game; the copy button and the bin sit above the link. */
function GameCard({ game: g, now, onDelete }: { game: GameSummary; now: number; onDelete: () => void }) {
  const empty = g.question_count === 0;
  return (
    <article className={cn(adminCard, adminLift, "group relative flex h-full flex-col p-5 sm:p-6")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[1.1875rem] font-semibold leading-snug tracking-[-0.01em] text-ink">
            <Link href={`/admin/games/${g.id}`} className="after:absolute after:inset-0 after:rounded-[28px] focus-visible:outline-offset-4">
              {g.name}
            </Link>
          </h3>
          <p className="mt-1 text-[0.8125rem] text-ink/60" suppressHydrationWarning>
            Created {ago(new Date(g.created_at).getTime(), now)}
          </p>
        </div>
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white"
        >
          <ArrowUpRight className="size-[18px]" strokeWidth={2.2} />
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <PhaseChip phase={g.phase} round={g.current_round} size="sm" />
        {g.rehearsal && (
          <Chip tone="pink" size="sm">
            Rehearsal
          </Chip>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 rounded-[18px] bg-paper-dim py-2.5 pl-4 pr-2">
        <span className="flex min-w-0 items-baseline gap-3">
          <span className={cn(adminLabel, "text-ink/60")}>Code</span>
          <span className="font-pixel text-[1.375rem] leading-none tracking-[0.14em] text-ink">{g.code}</span>
        </span>
        <CopyButton value={g.code} label={`Copy code ${g.code}`} className="relative z-10 size-9" />
      </div>

      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <dl className="flex gap-7">
          <div>
            <dt className={cn(adminLabel, "text-ink/60")}>Questions</dt>
            <dd className={cn("mt-2 font-pixel text-[1.75rem] leading-none tabular-nums", empty ? "text-pink-deep" : "text-ink")}>
              {g.question_count}
              {empty && <span className="sr-only"> (none yet)</span>}
            </dd>
          </div>
          <div>
            <dt className={cn(adminLabel, "text-ink/60")}>Players</dt>
            <dd className="mt-2 font-pixel text-[1.75rem] leading-none tabular-nums text-ink">{g.player_count}</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${g.name}`}
          title="Delete game"
          className={cn(
            adminPress,
            "relative z-10 grid size-10 place-items-center rounded-full text-ink/60 hover:bg-pink-50 hover:text-pink-deep",
          )}
        >
          <Trash2 aria-hidden className="size-[18px]" strokeWidth={2.1} />
        </button>
      </div>
    </article>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center rounded-[28px] border-2 border-dashed border-line bg-white/60 px-6 py-16 text-center">
      <span aria-hidden className="grid size-14 place-items-center rounded-[18px] bg-paper-dim text-ink/60">
        <Layers className="size-6" strokeWidth={1.8} />
      </span>
      <p className={cn(adminPoster, "mt-5 text-[1.5rem] text-ink")}>{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[0.9375rem] leading-relaxed text-ink/65">{body}</p>
    </div>
  );
}

function NewGameCard({ games, onCreated }: { games: GameSummary[]; onCreated: (href: string) => void }) {
  const [name, setName] = useState("");
  const [rehearsal, setRehearsal] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sources = games.filter((g) => g.question_count > 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const clean = name.trim();
    if (!clean) {
      setError("Give the game a name.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const g = await createGame({ name: clean, rehearsal });
      let copied = 0;
      if (copyFrom) {
        try {
          copied = (await copyQuestions(g.id, copyFrom)).copied;
        } catch (err) {
          toast.error("Game created, but the questions didn't copy", { description: errorMessage(err) });
        }
      }
      toast.success(`Created “${g.name}”`, { description: copied ? `Code ${g.code} · ${plural(copied, "question")} copied` : `Code ${g.code}` });
      setName("");
      setCopyFrom("");
      setRehearsal(false);
      onCreated(copied ? `/admin/games/${g.id}` : `/admin/games/${g.id}/questions`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <aside aria-labelledby="new-game-title" className="xl:sticky xl:top-6">
      <form onSubmit={submit} noValidate className={cn(adminCard, "flex flex-col gap-5 p-6 sm:p-7")}>
        <div>
          <p className={cn(adminLabel, "flex items-center gap-2 text-ink/60")}>
            <span aria-hidden className="size-2 rounded-full bg-pink" />
            Start one
          </p>
          <h2 id="new-game-title" className={cn(adminPoster, "mt-3 text-[1.875rem] text-ink")}>
            New game
          </h2>
          <p className="mt-2 text-[0.875rem] leading-relaxed text-ink/65">You get a six-letter join code. Add questions next, or copy a bank.</p>
        </div>
        <Field
          label="Name"
          placeholder="BeachHack'27 main stage"
          value={name}
          maxLength={80}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          error={error}
          disabled={pending}
        />
        <Toggle
          checked={rehearsal}
          onChange={setRehearsal}
          label="Rehearsal"
          description="Marked as practice in the list and on the projector."
          disabled={pending}
        />
        <Select
          label="Copy questions from"
          hint={sources.length ? "Optional. Copies every round's questions and images." : "No other game has questions yet."}
          value={copyFrom}
          onChange={(e) => setCopyFrom(e.target.value)}
          disabled={pending || sources.length === 0}
        >
          <option value="">Start empty</option>
          {sources.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.code}) · {plural(g.question_count, "question")}
            </option>
          ))}
        </Select>
        <Button type="submit" tone="ink" block loading={pending} className="mt-1">
          {pending ? "Creating" : "Create game"}
        </Button>
      </form>
    </aside>
  );
}
