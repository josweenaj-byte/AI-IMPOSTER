"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { AVATAR_IDS, Avatar, Button, Eyebrow, Field, Heading } from "@/components/ui";
import { SurfGround, surfCard, surfStage } from "@/components/ui/surf-ground";
import { ApiError, joinGame, type JoinResponse } from "@/lib/client/api";
import { NAME_MAX } from "@/lib/game/rules";
import { cn } from "@/lib/cn";
import { EASE_HOUSE, Rise, Screen, SPRING_TOUCH } from "./motion";

type Problem = { where: "name" | "form"; message: string };

const NAME_CODES = new Set(["NAME_TAKEN", "NAME_IN_USE", "NAME_REQUIRED"]);

function problemFor(err: unknown): Problem {
  if (!(err instanceof ApiError)) return { where: "form", message: "Something went wrong. Try again." };
  if (NAME_CODES.has(err.code)) {
    const message =
      err.code === "NAME_IN_USE"
        ? "Someone is playing with that name right now. Pick another one."
        : err.code === "NAME_TAKEN"
          ? "That name is taken in this game. Add an initial or pick another."
          : "Pick a name to play.";
    return { where: "name", message };
  }
  const message: Record<string, string> = {
    GAME_FULL: "This game is full. 30 players is the limit, sorry.",
    GAME_FINISHED: "This game has finished. Ask the host for the next code.",
    GAME_NOT_FOUND: "This game doesn't exist any more. Check the code on the big screen.",
    TOO_MANY_JOINS: "Lots of people are joining from this network. Wait a few seconds and try again.",
    AVATAR_REQUIRED: "Pick a face first.",
  };
  return { where: "form", message: message[err.code] ?? err.message };
}

/**
 * Make a player: the second step of the front door, so it wears the same blue ground and white card.
 * The chosen face and the name as typed sit in the middle as the player you're making (it's how the
 * big screen will show you), then the name, the twelve faces, and one black button.
 */
export function JoinScreen({
  code,
  gameName,
  playerCount,
  onJoined,
}: {
  code: string;
  gameName?: string;
  playerCount: number | null;
  onJoined: (res: JoinResponse) => void;
}) {
  const reduce = useReducedMotion();
  const [name, setName] = useState("");
  // Only ever rendered on the client (after the session store is ready), so a random start is safe.
  const [avatar, setAvatar] = useState<string>(() => AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const trimmed = name.trim();
  const inSoFar = playerCount ? `${playerCount} ${playerCount === 1 ? "player" : "players"} in so far` : "Be the first one in";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!trimmed) {
      setProblem({ where: "name", message: "Pick a name to play." });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onJoined(await joinGame(code, { name: trimmed, avatar }));
    } catch (err) {
      setProblem(problemFor(err));
      setBusy(false);
    }
  }

  return (
    <SurfGround>
      <div className={surfStage}>
        <Screen aria-labelledby="make-title" className={cn(surfCard, "max-w-[440px]")}>
          <Rise className="flex items-center justify-between gap-3">
            <Eyebrow dot className="min-w-0">
              <span className="truncate">{gameName || "Design Heist"}</span>
            </Eyebrow>
            <span className="shrink-0 rounded-full bg-paper-dim px-2.5 py-1 font-pixel text-[0.75rem] uppercase leading-none tracking-[0.06em] text-ink/70">
              {code}
            </span>
          </Rise>

          <Rise i={1} className="mt-5">
            <Heading as="h1" id="make-title" size="lg" script="player" align="center" className="text-[clamp(2rem,9vw,2.5rem)] leading-[1.02]">
              Make your player
            </Heading>
          </Rise>

          {/* The player as the big screen will show it: the face and the name as typed, in one row. */}
          <Rise i={2} className="mt-5 flex items-center gap-4 rounded-tile bg-paper-dim p-3 pr-4">
            <motion.span
              key={avatar}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.82, rotate: -6 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={reduce ? { duration: 0.15 } : SPRING_TOUCH}
              className="block shrink-0 rounded-full bg-white p-1"
            >
              <Avatar id={avatar} size={56} />
            </motion.span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                aria-live="polite"
                className={cn(
                  "truncate text-[1.375rem] font-light leading-tight tracking-[-0.03em]",
                  trimmed ? "text-ink" : "text-ink/60",
                )}
              >
                {trimmed || "Your name"}
              </span>
              <span className="truncate text-[0.8125rem] font-light text-ink/65">{inSoFar}</span>
            </span>
          </Rise>

          <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
            <Rise i={3}>
              <Field
                label="Your name"
                name="name"
                autoComplete="nickname"
                autoCapitalize="words"
                enterKeyHint="go"
                spellCheck={false}
                maxLength={NAME_MAX}
                placeholder="A nickname is fine"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (problem?.where === "name") setProblem(null);
                }}
                error={problem?.where === "name" ? problem.message : undefined}
                trailing={
                  <span aria-hidden className="pr-2 font-pixel text-[0.75rem] tabular-nums text-ink/60">
                    {NAME_MAX - name.length}
                  </span>
                }
              />
            </Rise>

            <Rise i={4}>
              <fieldset>
                <legend className="text-[0.9375rem] font-medium leading-tight">Pick a face</legend>
                <div role="radiogroup" aria-label="Pick a face" className="mt-3 grid grid-cols-4 gap-x-3 gap-y-3 min-[360px]:grid-cols-6 min-[360px]:gap-x-2 min-[360px]:gap-y-2.5">
                  {AVATAR_IDS.map((id) => {
                    const on = id === avatar;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={id}
                        onClick={() => setAvatar(id)}
                        className={cn(
                          "relative grid aspect-square touch-manipulation place-items-center rounded-full",
                          "transition-[transform,opacity] duration-150 ease-out active:scale-[0.92] motion-reduce:active:scale-100",
                          !on && "opacity-80 hover:opacity-100",
                        )}
                      >
                        <Avatar id={id} size={48} className="size-full" />
                        {on && (
                          <motion.span
                            layoutId={reduce ? undefined : "avatar-ring"}
                            transition={SPRING_TOUCH}
                            aria-hidden
                            className="absolute -inset-[3px] rounded-full ring-[2.5px] ring-ink"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </Rise>

            {/* Stays at the foot of the screen while the card is taller than the phone (small phones,
                or the keyboard up), so joining is always one tap away. */}
            <Rise
              i={5}
              className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-3 bg-white px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-9 sm:px-9"
            >
              {problem?.where === "form" && (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, y: reduce ? 0 : 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: EASE_HOUSE }}
                  className="rounded-tile bg-pink-50 px-4 py-3 text-[0.9375rem] font-medium leading-snug text-pink-deep"
                >
                  {problem.message}
                </motion.p>
              )}
              <Button type="submit" tone="ink" size="lg" block loading={busy}>
                {busy ? "Joining" : "Join the game"}
              </Button>
            </Rise>
          </form>

          <Rise i={6} className="mt-3 flex justify-center border-t border-line pt-2">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center text-[0.875rem] font-light text-ink/65 underline-offset-4 hover:text-ink hover:underline"
            >
              Wrong game? Enter another code
            </Link>
          </Rise>
        </Screen>
      </div>
    </SurfGround>
  );
}
