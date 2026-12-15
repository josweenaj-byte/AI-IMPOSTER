"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { PixelNumber } from "@/components/ui/pixel-number";
import { cn } from "@/lib/cn";
import type { PublicStateRow, RankedRow } from "@/lib/game/types";
import { EASE_MOVE, EXPO, StageEyebrow, gsap, useGSAP } from "./stage-kit";

/** Ranks and scores as the room last saw them on this screen, keyed by player id. */
export type BoardSnapshot = Map<string, { rank: number; score: number }>;

const TOP = 10;
const SETTLE_MS = 1100;

/**
 * Top 10. The list first appears as it stood the last time the standings were on screen (scores
 * included), then re-sorts: rows glide to their new places, scores count up, and a small arrow
 * shows who climbed. The first time, everyone counts up from zero.
 */
export function LeaderboardScene({
  state,
  rows,
  previous,
  onLeave,
  reduce,
}: {
  state: PublicStateRow;
  rows: RankedRow[];
  previous: BoardSnapshot;
  onLeave: (snapshot: BoardSnapshot) => void;
  reduce: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(reduce);
  // The snapshot to compare against is fixed when the scene mounts.
  const [before] = useState(previous);

  useEffect(() => {
    if (settled) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [settled]);

  // Hand the final standings back when the scene leaves, for the next visit's comparison.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);
  useEffect(
    () => () => onLeave(new Map(latest.current.map((r) => [r.id, { rank: r.rank, score: r.display_score }]))),
    [onLeave],
  );

  const top = useMemo(() => rows.slice(0, TOP), [rows]);
  const shown = useMemo(() => {
    if (settled) return top;
    return [...top].sort(
      (a, b) => (before.get(a.id)?.rank ?? Number.MAX_SAFE_INTEGER) - (before.get(b.id)?.rank ?? Number.MAX_SAFE_INTEGER) || a.rank - b.rank,
    );
  }, [settled, top, before]);

  useGSAP(
    () => {
      if (reduce) {
        gsap.from("[data-in]", { opacity: 0, duration: 0.4, ease: "power1.out" });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-in='meta']", { y: 18, opacity: 0, duration: 0.7 })
        .from("[data-in='line']", { yPercent: 110, duration: 1.0, stagger: 0.08 }, 0.05)
        .from("[data-in='lead']", { y: 16, opacity: 0, duration: 0.7 }, 0.3)
        .from("[data-in='row']", { x: 56, opacity: 0, duration: 0.8, stagger: 0.05 }, 0.15);
    },
    { scope: root },
  );

  const round = Math.min(state.current_round, 4);
  const finaleScores = top.length > 0 && top.some((r) => r.display_score !== r.score);

  return (
    <div ref={root} className="absolute inset-0 grid grid-cols-[560px_1fr] gap-[80px] px-[72px] py-[64px]">
      <div className="flex flex-col">
        <div data-in="meta">
          <StageEyebrow>Standings</StageEyebrow>
        </div>
        <h1 className="mt-12 font-light text-ink" style={{ fontSize: 150, lineHeight: 0.92, letterSpacing: "-0.055em" }}>
          <span className="block overflow-hidden pb-[0.06em]">
            <span data-in="line" className="block">
              Who&apos;s
            </span>
          </span>
          <span className="block overflow-hidden pb-[0.14em]">
            <span data-in="line" className="block">
              <span className="inline-block pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal text-pink-script">
                ahead
              </span>
            </span>
          </span>
        </h1>
        <p data-in="lead" className="mt-8 max-w-[22ch] text-[30px] font-light leading-[1.3] tracking-[-0.015em] text-ink/70">
          {state.phase === "LEADERBOARD" && round >= 1 ? `After round ${round} of 4. ` : ""}
          {rows.length > TOP ? `Top ${TOP} of ${rows.length} players.` : `${rows.length} ${rows.length === 1 ? "player" : "players"}.`}
          {finaleScores ? " Finale points only." : ""}
        </p>
        <RoundTrack state={state} />
      </div>

      {top.length === 0 ? (
        <p className="self-center text-[40px] font-light text-ink/60">No players yet.</p>
      ) : (
        <ol aria-label="Top players" className="flex flex-col justify-center gap-2">
          {shown.map((row, i) => {
            const prev = before.get(row.id);
            const score = settled ? row.display_score : (prev?.score ?? 0);
            const move = settled && prev ? prev.rank - row.rank : 0;
            const first = i === 0;
            return (
              <motion.li
                key={row.id}
                layout={reduce ? false : "position"}
                transition={{ layout: { duration: 0.95, ease: EASE_MOVE } }}
                className="relative"
              >
                <div
                  data-in="row"
                  className={cn(
                    "relative grid h-[80px] grid-cols-[76px_64px_60px_1fr_auto_200px] items-center gap-4 rounded-[22px] px-6 transition-colors duration-500",
                    first ? "bg-blue text-white" : i < 3 ? "bg-paper-dim text-ink" : "text-ink",
                  )}
                >
                  <span className={cn("font-pixel text-[40px] leading-none", first ? "text-white" : "text-ink")}>
                    {String(settled ? row.rank : i + 1).padStart(2, "0")}
                  </span>
                  <Movement move={move} visible={settled && Boolean(prev)} onBlue={first} />
                  <Avatar id={row.avatar} size={60} />
                  <span className="truncate text-[34px] font-light tracking-[-0.025em]">{row.name}</span>
                  <span className={cn("text-[17px] font-medium uppercase tracking-[0.14em]", first ? "text-white/70" : "text-ink/60")}>
                    {row.correct_count} correct
                  </span>
                  <PixelNumber value={score} countUp className="text-right" style={{ fontSize: 50 }} />
                  {i >= 3 && i < shown.length - 1 && <span aria-hidden className="absolute inset-x-6 -bottom-[5px] h-px bg-line" />}
                </div>
              </motion.li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Movement({ move, visible, onBlue }: { move: number; visible: boolean; onBlue: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 font-pixel text-[24px] leading-none transition-opacity duration-500",
        visible ? "opacity-100" : "opacity-0",
        move > 0 ? (onBlue ? "text-white" : "text-blue") : onBlue ? "text-white/60" : "text-ink/60",
      )}
      aria-label={move > 0 ? `Up ${move}` : move < 0 ? `Down ${-move}` : undefined}
    >
      {move > 0 ? (
        <>
          <ChevronUp aria-hidden className="size-6" strokeWidth={3} />
          {move}
        </>
      ) : move < 0 ? (
        <>
          <ChevronDown aria-hidden className="size-6" strokeWidth={3} />
          {-move}
        </>
      ) : (
        <span aria-hidden>–</span>
      )}
    </span>
  );
}

/** Where the game is: four round markers, filled once a round's questions have all been played. */
function RoundTrack({ state }: { state: PublicStateRow }) {
  return (
    <div data-in="lead" className="mt-auto">
      <p className="text-[17px] font-medium uppercase tracking-[0.16em] text-ink/60">Rounds</p>
      <ol className="mt-4 flex gap-3">
        {[1, 2, 3, 4].map((r) => {
          const total = state.progress.totals[String(r)] ?? 0;
          const done = total > 0 && (state.progress.completed[String(r)] ?? 0) >= total;
          return (
            <li
              key={r}
              aria-label={`Round ${r}${done ? ", played" : ""}`}
              className={cn(
                "grid h-[72px] w-[96px] place-items-center rounded-[18px] font-pixel text-[30px] leading-none",
                done ? "bg-blue text-white" : r === 4 ? "bg-ink text-pink" : "bg-paper-dim text-ink/60",
              )}
            >
              {r === 4 ? "F" : `R${r}`}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
