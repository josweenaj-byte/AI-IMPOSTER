"use client";

import { motion, useReducedMotion } from "motion/react";
import { Avatar, Button, Eyebrow, Heading, Label, PixelNumber } from "@/components/ui";
import type { RankedRow } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { ordinal, podiumPool } from "./game-helpers";
import { EASE_HOUSE, Rise, Screen } from "./motion";
import { useCelebrate } from "./useCelebrate";

/** The end: first and second, then how you finished. Confetti if you're on the podium. */
export function PodiumScreen({
  board,
  meId,
  gameId,
}: {
  board: RankedRow[];
  meId: string | null;
  gameId: string;
}) {
  const pool = podiumPool(board);
  const [first, second] = pool;
  const meRow = meId ? board.find((p) => p.id === meId) : undefined;
  const myPlace = meId ? pool.findIndex((p) => p.id === meId) : -1;
  const onPodium = myPlace === 0 || myPlace === 1;
  useCelebrate(onPodium, `podium:${gameId}:${meId}`);

  return (
    <Screen className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 pt-1">
        <Eyebrow dot>AI Imposter · Final</Eyebrow>
        <Heading as="h1" size="lg" script="winners">
          And the winners
        </Heading>
      </div>

      <div className="grid grid-cols-[1.25fr_1fr] items-end gap-3">
        {first && <Place row={first} place={1} me={first.id === meId} />}
        {second && <Place row={second} place={2} me={second.id === meId} />}
      </div>

      {meRow && (
        <Rise i={3} className="flex items-center justify-between gap-4 rounded-panel bg-paper-dim p-5">
          <div className="flex flex-col gap-1.5">
            <Label>Your result</Label>
            <p className="text-[1.25rem] font-light tracking-[-0.02em]">
              {onPodium
                ? myPlace === 0
                  ? "You won AI Imposter."
                  : "Second place. So close."
                : `${ordinal(meRow.rank)} of ${board.length}. Thanks for playing.`}
            </p>
          </div>
          <p className="flex flex-col items-end">
            <PixelNumber value={meRow.display_score} size="md" />
            <span className="text-[0.75rem] font-light text-ink/60">points</span>
          </p>
        </Rise>
      )}

      <Rise i={4} className="pt-2">
        <Button href="/" tone="quiet" block>
          Back to the start
        </Button>
      </Rise>
    </Screen>
  );
}

function Place({ row, place, me }: { row: RankedRow; place: 1 | 2; me: boolean }) {
  const reduce = useReducedMotion();
  const tall = place === 1;
  return (
    <motion.div
      initial={{ opacity: 0, y: reduce ? 0 : 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: EASE_HOUSE, delay: reduce ? 0 : place === 1 ? 0.35 : 0.15 }}
      className={cn(
        "flex flex-col justify-between gap-6 rounded-panel p-4",
        tall ? "min-h-[17rem] bg-blue text-white" : "min-h-[13rem] bg-ink text-white",
        me && "ring-[3px] ring-pink ring-offset-2 ring-offset-white",
      )}
    >
      <span className="font-pixel text-[3.5rem] leading-none">{place === 1 ? "1st" : "2nd"}</span>
      <div className="flex flex-col gap-2.5">
        <Avatar id={row.avatar} size={tall ? 64 : 48} ring="white" className="ring-offset-0" />
        <span className="line-clamp-2 break-words text-[1.25rem] font-light leading-tight tracking-[-0.03em]">{row.name}</span>
        <span className="flex items-baseline gap-1.5">
          <PixelNumber value={row.display_score} size="sm" className="text-[1.125rem]" />
          <span className="text-[0.75rem] text-white/70">pts</span>
        </span>
      </div>
    </motion.div>
  );
}
