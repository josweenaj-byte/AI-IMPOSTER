"use client";

import { Avatar, Eyebrow, Heading, Label, Lead } from "@/components/ui";
import type { RankedRow } from "@/lib/game/types";
import { cn } from "@/lib/cn";
import { ordinal } from "./game-helpers";
import { Rise, Screen } from "./motion";
import { useCelebrate } from "./useCelebrate";

/** The cut after round 3: a celebration for finalists, a warm seat in the stands for everyone else. */
export function QualificationScreen({
  board,
  meId,
  qualified,
  gameId,
}: {
  board: RankedRow[];
  meId: string;
  qualified: boolean;
  gameId: string;
}) {
  const finalists = board.filter((p) => p.qualified);
  const meRow = board.find((p) => p.id === meId);
  useCelebrate(qualified, `qualified:${gameId}:${meId}`);

  return (
    <Screen className="flex flex-col gap-6">
      {qualified ? (
        <Rise className="flex flex-col gap-5 rounded-stage bg-pink p-7 text-ink">
          <Eyebrow ground="pink" dot>
            Finalist
          </Eyebrow>
          <Heading as="h1" size="xl" script="finale" ground="pink" className="text-[2.75rem]">
            You made the finale
          </Heading>
          <p className="text-[1.0625rem] font-light leading-snug text-ink/80">
            {meRow ? `${ordinal(meRow.rank)} after three rounds. ` : ""}Round 4 is yours to win: AI or human, and the faster you
            are, the more it pays.
          </p>
        </Rise>
      ) : (
        <Rise className="flex flex-col gap-4 pt-1">
          <Eyebrow dot>The cut</Eyebrow>
          <Heading as="h1" size="lg" script="stands">
            Watch from the stands
          </Heading>
          <Lead className="text-[1.0625rem]">
            {meRow ? `You finished ${ordinal(meRow.rank)}. ` : ""}No finale seat this time, but stay: every finale question and its
            answer will show up right here.
          </Lead>
        </Rise>
      )}

      {finalists.length > 0 && (
        <Rise i={1}>
          <Label as="h2">The finalists</Label>
          <ul className="mt-3 flex flex-col">
            {finalists.map((p, i) => (
              <li
                key={p.id}
                className={cn(
                  "flex items-center gap-3 border-b border-line py-2.5",
                  i === 0 && "border-t",
                  p.id === meId && "font-semibold",
                )}
              >
                <span className="w-6 font-pixel text-[1rem] text-blue">{i + 1}</span>
                <Avatar id={p.avatar} size={36} ring={p.id === meId ? "pink" : undefined} />
                <span className="min-w-0 flex-1 truncate text-[1.0625rem] tracking-[-0.01em]">
                  {p.name}
                  {p.id === meId && <span className="font-light text-ink/60"> · you</span>}
                </span>
              </li>
            ))}
          </ul>
        </Rise>
      )}
    </Screen>
  );
}
