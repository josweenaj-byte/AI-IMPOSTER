"use client";

import { Star } from "lucide-react";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { RankedRow } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { fmt } from "./format";

/**
 * The host's live leaderboard: rank, face, name, presence, score, and a star to toggle a finalist
 * by hand (blue when they're in). Online = a heartbeat in the last 30 s.
 */
export function LiveLeaderboard({
  rows,
  isOnline,
  onToggleFinalist,
  pending,
  finaleScores,
  className,
}: {
  rows: RankedRow[];
  isOnline: (id: string) => boolean;
  onToggleFinalist: (p: RankedRow) => void;
  pending: (key: string) => boolean;
  /** Scores shown are finale-only (finaleResetScores in the finale). */
  finaleScores: boolean;
  className?: string;
}) {
  const online = rows.filter((r) => isOnline(r.id)).length;
  const finalists = rows.filter((r) => r.qualified).length;
  return (
    <section aria-labelledby="lb-title" className={cn(adminCard, "overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
        <h2 id="lb-title" className="text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em] text-ink">
          Leaderboard
        </h2>
        <p className="flex items-center gap-3 text-[0.75rem] font-light text-ink/60">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full bg-blue" />
            <span className="font-pixel text-ink">{online}</span>/{rows.length} online
          </span>
          {finalists > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star aria-hidden className="size-3 fill-blue text-blue" />
              <span className="font-pixel text-ink">{finalists}</span>
            </span>
          )}
        </p>
      </div>
      {finaleScores && <p className="px-5 pb-2 text-[0.75rem] font-light text-ink/60">Finale points only.</p>}
      {rows.length === 0 ? (
        <p className="border-t border-line px-5 py-10 text-center text-[0.875rem] font-light text-ink/60">
          No players yet. Share the join code.
        </p>
      ) : (
        <ol className="max-h-[34rem] overflow-y-auto border-t border-line [scrollbar-width:thin]">
          {rows.map((p) => {
            const on = isOnline(p.id);
            return (
              <li key={p.id} className="flex items-center gap-3 border-b border-line px-5 py-2.5 last:border-b-0">
                <span className={cn("w-6 shrink-0 text-right font-pixel text-[0.9375rem]", p.rank <= 3 ? "text-blue" : "text-ink/60")}>
                  {p.rank}
                </span>
                <span className="relative shrink-0">
                  <Avatar id={p.avatar} size={32} />
                  <span
                    aria-hidden
                    className={cn(
                      "absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-white transition-colors duration-300",
                      on ? "bg-blue" : "bg-line",
                    )}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium leading-tight">{p.name}</span>
                  <span className="block text-[0.75rem] font-light leading-tight text-ink/60">
                    {on ? "Online" : "Offline"} · {p.correct_count}/{p.total_answered} right
                  </span>
                </span>
                <span className="shrink-0 font-pixel text-[1rem] tabular-nums">{fmt(p.display_score)}</span>
                <button
                  type="button"
                  onClick={() => onToggleFinalist(p)}
                  disabled={pending(`fin-${p.id}`)}
                  aria-pressed={p.qualified}
                  aria-label={`${p.name}: finalist`}
                  title={p.qualified ? "Finalist (click to remove)" : "Make finalist"}
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.92] disabled:opacity-50 motion-reduce:active:scale-100",
                    p.qualified ? "bg-blue-50 text-blue" : "text-ink/30 hover:bg-paper-dim hover:text-ink/70",
                  )}
                >
                  <Star aria-hidden className={cn("size-4", p.qualified && "fill-current")} strokeWidth={2.2} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
