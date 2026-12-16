"use client";

import { motion, useReducedMotion } from "motion/react";
import { Avatar, Eyebrow, Heading, PixelNumber } from "@/components/ui";
import type { PublicStateRow, RankedRow } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { ordinal, roundLabel } from "./game-helpers";
import { EASE_HOUSE, Rise, Screen } from "./motion";

const TOP = 10;

/**
 * Standings, in the order a player reads them: where am I and how far off the next place, then the
 * top three on a podium, then everyone else with a bar against the leader's score. If you're below
 * the top ten your own row is pinned underneath.
 */
export function LeaderboardScreen({ state, board, meId }: { state: PublicStateRow; board: RankedRow[]; meId: string }) {
  const meRow = board.find((p) => p.id === meId) ?? null;
  const podium = board.slice(0, 3);
  const rest = board.slice(3, TOP);
  const pinned = meRow && meRow.rank > TOP ? meRow : null;
  const leader = Math.max(1, board[0]?.display_score ?? 0);
  const finale = state.current_round === 4;

  return (
    <Screen className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 pt-1">
        <Eyebrow dot>{finale ? "Finale · Standings" : `After ${roundLabel(state.current_round).kicker.toLowerCase()}`}</Eyebrow>
        <Heading as="h1" size="lg" script="ahead">
          Who&apos;s ahead
        </Heading>
      </div>

      {meRow && <YouStrip me={meRow} board={board} />}

      {podium.length > 0 && <Podium rows={podium} meId={meId} />}

      {rest.length > 0 && (
        <ol aria-label="The rest of the room" start={4} className="flex flex-col">
          {rest.map((p, i) => (
            <Row key={p.id} row={p} mine={p.id === meId} i={i} leader={leader} />
          ))}
        </ol>
      )}

      {pinned && (
        <div className="flex flex-col">
          <p aria-hidden className="pb-1 text-center font-pixel text-[0.875rem] tracking-[0.3em] text-ink/50">
            ···
          </p>
          <ol aria-label="Your place" start={pinned.rank}>
            <Row row={pinned} mine i={rest.length} leader={leader} />
          </ol>
        </div>
      )}
    </Screen>
  );
}

/** Your place, your points, and the one number that matters next: the gap. */
function YouStrip({ me, board }: { me: RankedRow; board: RankedRow[] }) {
  return (
    <Rise className="flex items-center justify-between gap-4 rounded-panel bg-blue px-5 py-4 text-white">
      <div className="flex items-baseline gap-2.5">
        <span className="text-[0.75rem] font-medium uppercase tracking-[0.14em] text-white/85">You&apos;re</span>
        <span className="font-pixel text-[2.75rem] leading-[0.9]">{ordinal(me.rank)}</span>
      </div>
      <div className="flex min-w-0 flex-col items-end gap-1 text-right">
        <span className="flex items-baseline gap-1.5">
          <PixelNumber value={me.display_score} countUp size="sm" className="text-[1.375rem]" />
          <span className="text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-white/85">pts</span>
        </span>
        <span className="max-w-[16ch] truncate text-[0.8125rem] font-light text-white/90">{gapLine(me, board)}</span>
      </div>
    </Rise>
  );
}

function gapLine(me: RankedRow, board: RankedRow[]): string {
  const others = board.filter((p) => p.id !== me.id);
  if (others.length === 0) return "Only player so far";
  if (me.rank === 1) {
    const tied = others.some((p) => p.display_score === me.display_score);
    if (tied) return "Tied for the lead";
    return `Ahead by ${me.display_score - Math.max(...others.map((p) => p.display_score))}`;
  }
  // The nearest score above yours: who to catch, and by how much.
  const above = others.filter((p) => p.display_score > me.display_score).sort((a, b) => a.display_score - b.display_score)[0];
  if (!above) return `Tied ${ordinal(me.rank)}`;
  return `${above.display_score - me.display_score} behind ${above.name}`;
}

const STEP: Record<number, { h: string; tone: string; face: number }> = {
  1: { h: "h-24", tone: "bg-blue text-white", face: 60 },
  2: { h: "h-[4.25rem]", tone: "bg-ink text-white", face: 48 },
  3: { h: "h-12", tone: "bg-pink text-ink", face: 48 },
};

/** The top three, second and third either side of first. Steps rise from the floor in turn. */
function Podium({ rows, meId }: { rows: RankedRow[]; meId: string }) {
  const reduce = useReducedMotion();
  // Display order: 2nd, 1st, 3rd (or 2nd, 1st with two players).
  const order = rows.length === 1 ? [rows[0]] : rows.length === 2 ? [rows[1], rows[0]] : [rows[1], rows[0], rows[2]];
  return (
    <ol aria-label="Top three" className="grid grid-cols-3 items-end gap-2">
      {order.map((p) => {
        const step = STEP[Math.min(p.rank, 3)];
        const mine = p.id === meId;
        const place = rows.indexOf(p); // 0 first, 1 second, 2 third: third rises first
        const delay = reduce ? 0 : 0.2 + (2 - place) * 0.12;
        return (
          <li
            key={p.id}
            aria-current={mine ? "true" : undefined}
            className={cn("flex min-w-0 flex-col items-center", rows.length === 1 && "col-start-2")}
          >
            <motion.div
              className="flex w-full min-w-0 flex-col items-center"
              initial={{ opacity: 0, y: reduce ? 0 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_HOUSE, delay: delay + 0.18 }}
            >
              <span className="relative">
                <Avatar id={p.avatar} size={step.face} ring={mine ? "ink" : undefined} />
                {mine && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-ink px-1.5 py-[3px] text-[0.625rem] font-semibold uppercase leading-none tracking-[0.12em] text-white">
                    You
                  </span>
                )}
              </span>
              <span className={cn("mt-2 max-w-full truncate text-[0.875rem] leading-tight tracking-[-0.01em]", mine ? "font-semibold" : "font-normal")}>
                {p.name}
              </span>
              <PixelNumber value={p.display_score} countUp size="sm" className="mt-0.5 text-[0.9375rem] text-ink/70" />
            </motion.div>
            <motion.div
              className={cn("mt-2 grid w-full place-items-center rounded-[16px] font-pixel text-[1.75rem] leading-none", step.h, step.tone)}
              style={{ originY: 1 }}
              initial={reduce ? { opacity: 0 } : { scaleY: 0 }}
              animate={reduce ? { opacity: 1 } : { scaleY: 1 }}
              transition={reduce ? { duration: 0.3 } : { type: "spring", stiffness: 220, damping: 24, delay }}
            >
              <span aria-label={`${ordinal(p.rank)} place`}>{p.rank}</span>
            </motion.div>
          </li>
        );
      })}
    </ol>
  );
}

/** Fourth place on: rank, face, name with a bar against the leader's score, points. */
function Row({ row, mine, i, leader }: { row: RankedRow; mine: boolean; i: number; leader: number }) {
  const reduce = useReducedMotion();
  const share = Math.max(0, Math.min(1, row.display_score / leader));
  const delay = reduce ? 0 : 0.5 + Math.min(i, 8) * 0.05;
  return (
    <motion.li
      initial={{ opacity: 0, y: reduce ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE_HOUSE, delay }}
      aria-current={mine ? "true" : undefined}
      className={cn(
        "grid grid-cols-[1.75rem_auto_1fr_auto] items-center gap-3 border-b border-line px-3 py-3",
        mine && "rounded-tile border-transparent bg-blue-50 ring-1 ring-inset ring-blue/30",
      )}
    >
      <span className="font-pixel text-[1.0625rem] tabular-nums text-ink/55">{row.rank}</span>
      <Avatar id={row.avatar} size={32} />
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className={cn("truncate text-[0.9375rem] leading-tight tracking-[-0.01em]", mine ? "font-semibold" : "font-normal")}>
          {row.name}
          {mine && <span className="font-light text-ink/60"> · you</span>}
          {row.qualified && <span className="ml-2 inline-block size-1.5 translate-y-[-2px] rounded-full bg-pink" title="Finalist" />}
        </span>
        <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-line">
          <motion.span
            className={cn("block h-full w-full rounded-full", mine ? "bg-blue" : "bg-ink/35")}
            style={{ originX: 0 }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: share }}
            transition={reduce ? { duration: 0 } : { duration: 0.9, ease: EASE_HOUSE, delay: delay + 0.1 }}
          />
        </span>
      </span>
      <PixelNumber value={row.display_score} countUp size="sm" className="text-[1.0625rem]" />
    </motion.li>
  );
}
