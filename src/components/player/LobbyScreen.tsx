"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Avatar, Eyebrow, Heading, Label, Lead, PixelNumber } from "@/components/ui";
import type { RankedRow } from "@/lib/game/types";
import { Rise, Screen, SPRING_TOUCH } from "./motion";

const steps = (finalists: number) => [
  { title: "AI or human", body: "One picture. Was it made by a person or a machine?" },
  { title: "Pick the AI", body: "Two pictures, one imposter image. Tap the one AI made." },
  { title: "Find the AI", body: "Four pictures now. Still one imposter image to find." },
  { title: "The finale", body: `Top ${finalists === 5 ? "five" : finalists} only. Faster right answers score more.` },
];

const FACES_SHOWN = 14;

/** In the room, waiting for the host. Shows who else is in, live. */
export function LobbyScreen({
  avatar,
  playerCount,
  players,
  meId,
  finalistCount,
}: {
  avatar: string;
  playerCount: number;
  players: RankedRow[];
  meId: string | null;
  finalistCount: number;
}) {
  const reduce = useReducedMotion();
  // Newest first so arrivals land at the front of the row.
  const others = [...players]
    .filter((p) => p.id !== meId)
    .sort((a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime());
  const shown = others.slice(0, FACES_SHOWN);
  const extra = others.length - shown.length;

  return (
    <Screen className="flex flex-col gap-8">
      <div className="flex flex-col items-start gap-5">
        <Rise>
          <span className="relative block">
            <Avatar id={avatar} size={88} ring="blue" />
          </span>
        </Rise>
        <Rise i={1}>
          <Heading as="h1" size="lg" script="game">
            You&apos;re in the game
          </Heading>
        </Rise>
        <Rise i={2}>
          <Lead className="text-[1.0625rem]">
            Waiting for the host to start. Keep this page open, the first question lands here.
          </Lead>
        </Rise>
      </div>

      <Rise i={3} className="rounded-panel bg-paper-dim p-5">
        <div className="flex items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <Label>In the room</Label>
            <p className="flex items-baseline gap-2">
              <PixelNumber value={playerCount} countUp size="lg" />
              <span className="text-[0.9375rem] font-light text-ink/70">{playerCount === 1 ? "player" : "players"}</span>
            </p>
          </div>
          <Eyebrow className="pb-1.5 text-ink/60">Max 30</Eyebrow>
        </div>
        {shown.length > 0 && (
          <ul aria-label="Other players" className="mt-4 flex flex-wrap gap-1.5">
            <AnimatePresence initial={false}>
              {shown.map((p) => (
                <motion.li
                  key={p.id}
                  layout={!reduce}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: reduce ? 1 : 0.8, transition: { duration: 0.15 } }}
                  transition={SPRING_TOUCH}
                  title={p.name}
                >
                  <Avatar id={p.avatar} size={34} label={p.name} className="ring-2 ring-white" />
                </motion.li>
              ))}
            </AnimatePresence>
            {extra > 0 && (
              <li className="grid h-[34px] min-w-[34px] place-items-center rounded-full bg-white px-2 font-pixel text-[0.75rem] text-ink/70">
                +{extra}
              </li>
            )}
          </ul>
        )}
      </Rise>

      <Rise i={4}>
        <Label as="h2">How it plays</Label>
        <ol className="mt-3">
          {steps(finalistCount).map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.25rem_1fr] gap-x-2 border-t border-line py-3.5 last:border-b">
              <span className="font-pixel text-[1.375rem] leading-none text-blue">{i + 1}</span>
              <span className="flex flex-col gap-1">
                <span className="text-[1.0625rem] leading-tight tracking-[-0.02em]">{s.title}</span>
                <span className="text-[0.875rem] font-light leading-snug text-ink/65">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </Rise>
    </Screen>
  );
}
