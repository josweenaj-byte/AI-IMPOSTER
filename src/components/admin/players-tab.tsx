"use client";

import { useState } from "react";
import { UserX } from "lucide-react";
import { Avatar, PixelNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminAction } from "@/lib/client/api";
import { MAX_PLAYERS } from "@/lib/game/rules";
import type { RankedRow } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { SectionHead, Toggle } from "./controls";
import { ago, avgSeconds, fmt, plural } from "./format";
import { useGameConsole } from "./game-console";
import { useAction } from "./use-action";

/**
 * Everyone in the game, in leaderboard order: face, name, presence, score, finale points,
 * accuracy, average answer time, a finalist switch, and kick (asks first; their answers go too).
 */
export function PlayersTab() {
  const { live, gameId, isOnline, lastSeen, clock } = useGameConsole();
  const { run, pending } = useAction();
  const [kick, setKick] = useState<RankedRow | null>(null);
  const rows = live.leaderboard;
  const online = rows.filter((p) => isOnline(p.id)).length;
  const finalists = rows.filter((p) => p.qualified).length;

  return (
    <section aria-labelledby="players-title">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <SectionHead as="h2" title={<span id="players-title">Players</span>} count={rows.length} />
        <dl className="flex gap-8">
          <Stat label="Online" value={online} />
          <Stat label="Finalists" value={finalists} />
          <Stat label="Max" value={MAX_PLAYERS} muted />
        </dl>
      </div>

      <div className={cn(adminCard, "mt-5 overflow-x-auto")}>
        {rows.length === 0 ? (
          <p className="px-6 py-16 text-center text-[1rem] font-light text-ink/60">
            Nobody has joined yet. Players join from the code or the /play link.
          </p>
        ) : (
          <table className="w-full min-w-[52rem] border-collapse text-left">
            <caption className="sr-only">Players, in leaderboard order</caption>
            <thead>
              <tr className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-ink/60">
                <th scope="col" className="w-14 py-3.5 pl-6 pr-2 text-right font-medium">#</th>
                <th scope="col" className="px-3 py-3.5 font-medium">Player</th>
                <th scope="col" className="px-3 py-3.5 text-right font-medium">Score</th>
                <th scope="col" className="px-3 py-3.5 text-right font-medium">Finale</th>
                <th scope="col" className="px-3 py-3.5 text-right font-medium">Right</th>
                <th scope="col" className="px-3 py-3.5 text-right font-medium">Avg time</th>
                <th scope="col" className="px-3 py-3.5 font-medium">Finalist</th>
                <th scope="col" className="py-3.5 pl-3 pr-6">
                  <span className="sr-only">Kick</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const on = isOnline(p.id);
                const seen = lastSeen.get(p.id);
                return (
                  <tr key={p.id} className="border-t border-line">
                    <td className={cn("py-3 pl-6 pr-2 text-right font-pixel text-[1rem]", p.rank <= 3 ? "text-blue" : "text-ink/60")}>
                      {p.rank}
                    </td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-3">
                        <span className="relative shrink-0">
                          <Avatar id={p.avatar} size={40} />
                          <span
                            aria-hidden
                            className={cn("absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-white", on ? "bg-blue" : "bg-line")}
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[0.9375rem] font-medium">{p.name}</span>
                          <span className={cn("block text-[0.75rem] font-light", on ? "text-blue-deep" : "text-ink/60")}>
                            {on ? "Online" : seen ? `Offline · seen ${ago(seen, clock)}` : "Offline"}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-pixel text-[1.0625rem] tabular-nums">{fmt(p.score)}</td>
                    <td className="px-3 py-3 text-right font-pixel text-[1rem] tabular-nums text-ink/70">{fmt(p.finale_score)}</td>
                    <td className="px-3 py-3 text-right text-[0.875rem] tabular-nums text-ink/80">
                      {p.correct_count}/{p.total_answered}
                    </td>
                    <td className="px-3 py-3 text-right text-[0.875rem] tabular-nums text-ink/80">{avgSeconds(p.total_response_ms, p.total_answered)}</td>
                    <td className="px-3 py-3">
                      <Toggle
                        hideLabel
                        label={`${p.name} is a finalist`}
                        checked={p.qualified}
                        pending={pending(`fin-${p.id}`)}
                        onChange={() =>
                          void run(`fin-${p.id}`, () => adminAction(gameId, { action: "toggle_finalist", playerId: p.id }), {
                            success: p.qualified ? `${p.name} is no longer a finalist` : `${p.name} is a finalist`,
                          })
                        }
                      />
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => setKick(p)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-semibold text-pink-deep transition-[background-color,transform] duration-150 ease-out hover:bg-pink-50 active:scale-[0.97] motion-reduce:active:scale-100"
                      >
                        <UserX aria-hidden className="size-4" strokeWidth={2.2} />
                        Kick<span className="sr-only"> {p.name}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmDialog
        open={kick !== null}
        onOpenChange={(o) => !o && setKick(null)}
        title={kick ? `Kick ${kick.name}?` : "Kick player?"}
        description={
          kick && (
            <>
              They leave the game, and their {plural(kick.score, "point")} and answers go with them. Their phone returns to the join
              screen.
            </>
          )
        }
        confirmLabel="Kick player"
        onConfirm={async () => {
          if (!kick) return;
          const ok = await run(`kick-${kick.id}`, () => adminAction(gameId, { action: "kick", playerId: kick.id }), {
            success: `${kick.name} was removed`,
          });
          return ok !== undefined;
        }}
      />
    </section>
  );
}

function Stat({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <div>
      <dt className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-ink/60">{label}</dt>
      <dd className="mt-1.5">
        <PixelNumber value={value} size="md" className={muted ? "text-ink/60" : ""} />
      </dd>
    </div>
  );
}
