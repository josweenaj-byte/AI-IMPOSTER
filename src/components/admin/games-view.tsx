"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Chip, Field, Heading, PixelNumber } from "@/components/ui";
import { copyQuestions, createGame, deleteGame, listGames, type GameSummary } from "@/lib/client/api";
import { ConfirmDialog } from "./confirm-dialog";
import { CopyButton, SectionHead, Toggle } from "./controls";
import { ago, plural } from "./format";
import { PhaseChip } from "./phase-chip";
import { Select } from "./select";
import { errorMessage } from "./use-action";

/**
 * /admin: every game (newest first) beside a "New game" card. A row opens the game; the bin asks
 * first. Creating can copy another game's question bank, then opens the new game (its Questions
 * tab when the bank is empty, else Live).
 */
export function GamesView({ initial, now: serverNow }: { initial: GameSummary[]; now: number }) {
  const router = useRouter();
  const [games, setGames] = useState(initial);
  const [now, setNow] = useState(serverNow);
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

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem] xl:gap-10">
      <section aria-labelledby="games-title" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Heading as="h1" id="games-title" size="lg" script="games">
              Your games
            </Heading>
            <p className="mt-2 text-[0.9375rem] font-light text-ink/65">
              One game per session. Rehearsals are for practice runs before the real thing.
            </p>
          </div>
          <p className="flex items-baseline gap-2 text-[0.875rem] font-light text-ink/60">
            <PixelNumber value={games.length} size="md" className="text-ink" />
            {games.length === 1 ? "game" : "games"}
          </p>
        </div>

        <div className="mt-6 overflow-hidden rounded-panel ring-1 ring-inset ring-line">
          {games.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-[1.125rem] font-light text-ink">No games yet.</p>
              <p className="mt-1 text-[0.9375rem] font-light text-ink/60">Create the first one with “New game”.</p>
            </div>
          ) : (
            <table className="w-full table-fixed border-collapse text-left">
              <caption className="sr-only">Games</caption>
              <thead>
                <tr className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-ink/60">
                  <th scope="col" className="py-3.5 pl-5 pr-3 font-medium sm:pl-6">Game</th>
                  <th scope="col" className="w-[9.5rem] px-3 py-3.5 font-medium">Code</th>
                  <th scope="col" className="hidden w-[10.5rem] px-3 py-3.5 font-medium md:table-cell">Phase</th>
                  <th scope="col" className="w-[5.5rem] px-3 py-3.5 text-right font-medium">Players</th>
                  <th scope="col" className="hidden w-[6.5rem] px-3 py-3.5 text-right font-medium lg:table-cell">Questions</th>
                  <th scope="col" className="w-[3.75rem] py-3.5 pl-3 pr-5 sm:w-[8.5rem] sm:pr-6">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {games.map((g) => (
                  <tr key={g.id} className="group relative border-t border-line transition-colors duration-150 hover:bg-paper-dim/60">
                    <td className="py-4 pl-5 pr-3 sm:pl-6">
                      <Link
                        href={`/admin/games/${g.id}`}
                        className="block truncate text-[1rem] font-medium leading-snug text-ink after:absolute after:inset-0 focus-visible:outline-offset-4"
                      >
                        {g.name}
                      </Link>
                      <span className="mt-1 flex min-w-0 items-center gap-2 whitespace-nowrap text-[0.8125rem] font-light text-ink/60">
                        {g.rehearsal && (
                          <Chip tone="pink" size="sm">
                            Rehearsal
                          </Chip>
                        )}
                        <span suppressHydrationWarning>Created {ago(new Date(g.created_at).getTime(), now)}</span>
                      </span>
                    </td>
                    <td className="px-3 py-4">
                      <span className="relative z-10 inline-flex items-center gap-2">
                        <span className="font-pixel text-[1.0625rem] tracking-[0.12em] text-ink">{g.code}</span>
                        <CopyButton value={g.code} label={`Copy code ${g.code}`} className="size-8" />
                      </span>
                    </td>
                    <td className="hidden px-3 py-4 md:table-cell">
                      <PhaseChip phase={g.phase} round={g.current_round} size="sm" />
                    </td>
                    <td className="px-3 py-4 text-right">
                      <PixelNumber value={g.player_count} size="sm" />
                    </td>
                    <td className="hidden px-3 py-4 text-right lg:table-cell">
                      <PixelNumber
                        value={g.question_count}
                        size="sm"
                        className={g.question_count === 0 ? "text-pink-deep" : ""}
                        title={g.question_count === 0 ? "No questions yet" : undefined}
                      />
                    </td>
                    <td className="py-4 pl-3 pr-5 sm:pr-6">
                      <span className="relative z-10 flex items-center justify-end gap-1.5">
                        <Link
                          href={`/admin/games/${g.id}`}
                          className="hidden h-9 items-center gap-1 rounded-full bg-blue px-3.5 text-[0.8125rem] font-semibold text-white transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 sm:inline-flex"
                        >
                          Open
                          <ArrowUpRight aria-hidden className="size-4" strokeWidth={2.2} />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setToDelete(g)}
                          aria-label={`Delete ${g.name}`}
                          title="Delete game"
                          className="grid size-9 place-items-center rounded-full text-ink/60 transition-[color,background-color,transform] duration-150 ease-out hover:bg-pink-50 hover:text-pink-deep active:scale-[0.94] motion-reduce:active:scale-100"
                        >
                          <Trash2 aria-hidden className="size-4" strokeWidth={2.2} />
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <NewGameCard
        games={games}
        onCreated={(href) => {
          void refresh();
          router.push(href);
        }}
      />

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
    <aside aria-labelledby="new-game-title" className="xl:pt-[4.75rem]">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5 rounded-panel bg-paper-dim p-6 xl:sticky xl:top-6">
        <SectionHead title={<span id="new-game-title">New game</span>} />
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
        <Button type="submit" block loading={pending} className="mt-1">
          {pending ? "Creating" : "Create game"}
        </Button>
      </form>
    </aside>
  );
}
