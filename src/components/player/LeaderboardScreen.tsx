"use client";

import { motion, useReducedMotion } from "motion/react";
import { Avatar, Eyebrow, Heading, Label, PixelNumber } from "@/components/ui";
import type { PublicStateRow, RankedRow } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { ordinal, roundLabel } from "./game-helpers";
import { EASE_HOUSE, Rise, Screen } from "./motion";

const TOP = 10;

/** Standings: your place up top, the top ten, and your own row pinned underneath if you're further down. */
export function LeaderboardScreen({ state, board, meId }: { state: PublicStateRow; board: RankedRow[]; meId: string }) {
  const meRow = board.find((p) => p.id === meId) ?? null;
  const top = board.slice(0, TOP);
  const pinned = meRow && meRow.rank > TOP ? meRow : null;
  const finale = state.current_round === 4;

  return (
    <Screen className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 pt-1">
        <Eyebrow dot>{finale ? "Finale · Standings" : `After ${roundLabel(state.current_round).kicker.toLowerCase()}`}</Eyebrow>
        <Heading as="h1" size="lg" script="ahead">
          Who&apos;s ahead
        </Heading>
      </div>

      {meRow && (
        <Rise className="flex items-end justify-between gap-4 rounded-panel bg-blue p-6 text-white">
          <div className="flex flex-col gap-2">
            <Label ground="blue">You&apos;re</Label>
            <p className="font-pixel text-[3.5rem] leading-[0.9]">{ordinal(meRow.rank)}</p>
          </div>
          <p className="flex flex-col items-end gap-1.5 text-right">
            <PixelNumber value={meRow.display_score} countUp size="md" />
            <span className="text-[0.875rem] font-light text-white/80">
              points · {board.length} {board.length === 1 ? "player" : "players"}
            </span>
          </p>
        </Rise>
      )}

      <ol aria-label="Top ten" className="flex flex-col">
        {top.map((p, i) => (
          <Row key={p.id} row={p} mine={p.id === meId} i={i} />
        ))}
      </ol>

      {pinned && (
        <div className="flex flex-col">
          <p aria-hidden className="pb-1 text-center font-pixel text-[0.875rem] tracking-[0.3em] text-ink/40">
            ···
          </p>
          <ol aria-label="Your place" start={pinned.rank}>
            <Row row={pinned} mine i={TOP} />
          </ol>
        </div>
      )}
    </Screen>
  );
}

function Row({ row, mine, i }: { row: RankedRow; mine: boolean; i: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={{ opacity: 0, y: reduce ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE_HOUSE, delay: reduce ? 0 : 0.15 + Math.min(i, 10) * 0.05 }}
      aria-current={mine ? "true" : undefined}
      className={cn(
        "grid grid-cols-[2.25rem_auto_1fr_auto] items-center gap-3 border-b border-line px-3 py-2.5",
        mine && "rounded-tile border-transparent bg-blue-50 ring-1 ring-inset ring-blue/30",
      )}
    >
      <span className={cn("font-pixel text-[1.125rem] tabular-nums", row.rank <= 3 ? "text-blue" : "text-ink/55")}>{row.rank}</span>
      <Avatar id={row.avatar} size={32} />
      <span className={cn("truncate text-[1rem] tracking-[-0.01em]", mine ? "font-semibold" : "font-normal")}>
        {row.name}
        {mine && <span className="font-light text-ink/60"> · you</span>}
        {row.qualified && <span className="ml-2 inline-block size-1.5 translate-y-[-2px] rounded-full bg-pink" title="Finalist" />}
      </span>
      <PixelNumber value={row.display_score} countUp size="sm" className="text-[1.0625rem]" />
    </motion.li>
  );
}
