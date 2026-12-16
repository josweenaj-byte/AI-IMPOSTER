"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AVATAR_IDS, Avatar, Button, Eyebrow, Field, Heading, Panel } from "@/components/ui";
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

/** Make a player: a name, one of the 12 faces, and in you go. */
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
    <Screen className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,env(safe-area-inset-top))]">
      <Rise className="flex items-center justify-between gap-3">
        <Eyebrow dot>{gameName || "AI Imposter"}</Eyebrow>
        <span className="font-pixel text-[0.8125rem] uppercase tracking-[0.08em] text-ink/60">Game {code}</span>
      </Rise>

      <Rise i={1}>
        <Heading as="h1" size="lg" script="player" className="mt-6">
          Make your player
        </Heading>
      </Rise>

      <form onSubmit={submit} noValidate className="mt-6 flex flex-1 flex-col gap-6">
        {/* The card people see beside their name on the big screen. */}
        <Rise i={2}>
          <Panel tone="blue" padding="none" className="flex items-center gap-4 p-4">
            <motion.span
              key={avatar}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={reduce ? { duration: 0.15 } : SPRING_TOUCH}
              className="shrink-0"
            >
              <Avatar id={avatar} size={64} className="ring-2 ring-white" />
            </motion.span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-[1.5rem] font-light leading-tight tracking-[-0.03em]">
                {trimmed || <span className="text-white/85">Your name</span>}
              </span>
              <span className="text-[0.875rem] font-light text-white/90">
                {playerCount ? `${playerCount} ${playerCount === 1 ? "player" : "players"} in so far` : "Be the first one in"}
              </span>
            </span>
          </Panel>
        </Rise>

        <Rise i={3}>
          <Field
            label="Your name"
            name="name"
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="go"
            spellCheck={false}
            maxLength={NAME_MAX}
            placeholder="What should the screen call you?"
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
            <div role="radiogroup" aria-label="Pick a face" className="mt-3 grid grid-cols-6 gap-2.5">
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
                      "transition-transform duration-150 ease-out active:scale-[0.94] motion-reduce:active:scale-100",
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

        <div className="mt-auto flex flex-col gap-3 pt-2">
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
          <Button type="submit" size="lg" block loading={busy}>
            {busy ? "Joining" : "Join the game"}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
