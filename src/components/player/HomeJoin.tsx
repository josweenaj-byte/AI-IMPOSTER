"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Button, Eyebrow, Field, Heading, Lead } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EASE_HOUSE, Rise } from "./motion";

const CODE_LEN = 6;

/** Four tiles, one of them the imposter: the game in one glance. Decorative. */
function Tiles() {
  const reduce = useReducedMotion();
  const tiles = [
    { label: "A", tone: "bg-blue text-white" },
    { label: "B", tone: "bg-paper-dim text-ink ring-1 ring-inset ring-line" },
    { label: "AI", tone: "bg-pink text-ink" },
    { label: "D", tone: "bg-ink text-white" },
  ];
  return (
    <div aria-hidden className="grid grid-cols-4 gap-2">
      {tiles.map((t, i) => (
        <motion.span
          key={t.label}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, rotate: i === 2 ? -6 : 0 }}
          animate={{ opacity: 1, y: 0, rotate: i === 2 ? -4 : 0 }}
          transition={
            reduce
              ? { duration: 0.3 }
              : i === 2
                ? { type: "spring", stiffness: 260, damping: 18, delay: 0.55 }
                : { duration: 0.7, ease: EASE_HOUSE, delay: 0.2 + i * 0.07 }
          }
          className={cn("grid aspect-square place-items-center rounded-tile font-pixel text-[clamp(1.5rem,8.5vw,2.75rem)]", t.tone)}
        >
          {t.label}
        </motion.span>
      ))}
    </div>
  );
}

/** The front door: one code box, one button. Works without JavaScript too (plain GET form). */
export function HomeJoin({ initialCode, error }: { initialCode: string; error: string | null }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode.slice(0, CODE_LEN));
  const [localError, setLocalError] = useState<string | null>(null);
  // The server's error shows until the code is edited; a new submit shows the next answer.
  const [editedSince, setEditedSince] = useState(false);
  const [pending, startTransition] = useTransition();

  const shownError = localError ?? (editedSince ? null : error);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.length < 4) {
      setLocalError(code ? "Codes are six letters and numbers." : "Type the code from the big screen.");
      return;
    }
    setLocalError(null);
    setEditedSince(false);
    startTransition(() => router.push(`/?code=${encodeURIComponent(code)}`));
  }

  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] md:justify-center md:py-16">
      <Rise>
        <Eyebrow dot>BeachHack&apos;27 · Live quiz</Eyebrow>
      </Rise>

      <Rise i={1} className="mt-7">
        <Heading as="h1" size="display" script="imposter" className="text-[clamp(3rem,15vw,4.75rem)] leading-[0.95]">
          Spot the imposter
        </Heading>
      </Rise>

      <Rise i={2} className="mt-5">
        <Lead className="text-[1.0625rem]">One picture in every round was made by AI. Find it before the clock runs out.</Lead>
      </Rise>

      <div className="mt-8">
        <Tiles />
      </div>

      <form action="/" method="get" onSubmit={submit} noValidate className="mt-auto flex flex-col gap-4 pt-10 md:mt-10">
        <Rise i={4}>
          <Field
            label="Game code"
            name="code"
            pixel
            size="lg"
            placeholder="ABC123"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={CODE_LEN}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LEN));
              setLocalError(null);
              setEditedSince(true);
            }}
            error={shownError ?? undefined}
            hint={shownError ? undefined : "It's on the big screen."}
          />
        </Rise>
        <Rise i={5}>
          <Button type="submit" size="lg" block loading={pending}>
            {pending ? "Finding your game" : "Join"}
          </Button>
        </Rise>
      </form>

      <Rise i={6} className="mt-8 flex justify-center">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center gap-1 text-[0.875rem] font-light text-ink/60 underline-offset-4 hover:underline"
        >
          Hosting? Open the console
          <ArrowUpRight aria-hidden className="size-3.5" strokeWidth={2} />
        </Link>
      </Rise>
    </main>
  );
}
