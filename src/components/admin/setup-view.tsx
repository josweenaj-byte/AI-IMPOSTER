"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Images, MonitorPlay, Users } from "lucide-react";
import { toast } from "sonner";
import { Button, Field } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createGame } from "@/lib/client/api";
import { adminCard, adminLabel, adminPoster } from "./admin-ui";
import { Toggle } from "./controls";
import { errorMessage } from "./use-action";

const EASE = [0.16, 1, 0.3, 1] as const;

const STEPS = [
  { icon: Images, title: "Add the questions", body: "Four rounds of pictures. Mark which one the AI made." },
  { icon: MonitorPlay, title: "Put up the projector", body: "The big screen shows the join code and a QR." },
  { icon: Users, title: "Run it live", body: "Players join on their phones. You start each round." },
] as const;

/**
 * /admin with no game yet: the one card that sets the game up, beside what happens next. The
 * console runs a single game, so this page only ever appears once (or after the game is deleted).
 */
export function SetupView() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [name, setName] = useState("Design Heist");
  const [rehearsal, setRehearsal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const clean = name.trim();
    if (!clean) {
      setError("Give the game a name.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const g = await createGame({ name: clean, rehearsal });
      toast.success(`“${g.name}” is set up`, { description: `Join code ${g.code}` });
      router.replace(`/admin/games/${g.id}/questions`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  };

  const rise = (i: number) =>
    reduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
      : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, ease: EASE, delay: 0.06 * i } };

  return (
    <div className="mx-auto grid max-w-[68rem] gap-6 pt-4 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-8 lg:pt-10">
      <motion.section {...rise(0)} aria-labelledby="setup-title" className="rounded-[28px] bg-blue p-7 text-white sm:p-10">
        <p className={cn(adminLabel, "flex items-center gap-2 text-white/85")}>
          <span aria-hidden className="size-2 rounded-full bg-pink" />
          Host console
        </p>
        <h1 id="setup-title" className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className={cn(adminPoster, "text-[2.75rem] sm:text-[4rem]")}>Set up the game</span>
          <span className="font-script text-[2rem] leading-none text-pink-soft sm:text-[2.5rem]">once.</span>
        </h1>
        <p className="mt-4 max-w-[46ch] text-[0.9375rem] leading-relaxed text-white/90 sm:text-base">
          This console runs one game. Name it, and you get the join code players type on their phones.
        </p>
        <ol className="mt-8 grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[22px] bg-white/10 p-4">
              <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white text-blue">
                <s.icon className="size-[18px]" strokeWidth={2.1} />
              </span>
              <p className="mt-4 text-[0.9375rem] font-semibold">
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </p>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-white/85">{s.body}</p>
            </li>
          ))}
        </ol>
      </motion.section>

      <motion.form {...rise(1)} onSubmit={submit} noValidate aria-labelledby="new-game-title" className={cn(adminCard, "flex flex-col gap-5 self-start p-6 sm:p-7")}>
        <div>
          <p className={cn(adminLabel, "text-ink/60")}>The game</p>
          <h2 id="new-game-title" className={cn(adminPoster, "mt-3 text-[1.875rem] text-ink")}>
            Name it
          </h2>
        </div>
        <Field
          label="Name"
          placeholder="Design Heist"
          value={name}
          maxLength={80}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          error={error}
          disabled={pending}
        />
        <Toggle
          checked={rehearsal}
          onChange={setRehearsal}
          label="Rehearsal"
          description="Marked as practice on the projector. Turn it off in Settings before the real thing."
          disabled={pending}
        />
        <Button type="submit" tone="ink" block loading={pending} className="mt-1">
          {pending ? "Setting up" : "Create game"}
        </Button>
      </motion.form>
    </div>
  );
}
