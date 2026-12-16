"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useAnimate, useReducedMotion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Button, Eyebrow, Heading } from "@/components/ui";
import { CodeInput } from "@/components/ui/code-input";
import { SurfGround, surfCard } from "@/components/ui/surf-ground";
import { cn } from "@/lib/cn";
import { EASE_HOUSE, Rise } from "./motion";

const CODE_LEN = 6;

/**
 * The front door: the Design Heist blue with the surf along the foot and one white card holding
 * everything: what this is, the code boxes and one black button. Works without JavaScript too (plain GET form; the code input carries `name`).
 */
export function HomeJoin({ initialCode, error }: { initialCode: string; error: string | null }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [code, setCode] = useState(initialCode.slice(0, CODE_LEN));
  const [localError, setLocalError] = useState<string | null>(null);
  // The server's error shows until the code is edited; a new submit shows the next answer.
  const [editedSince, setEditedSince] = useState(false);
  // Bumped on each refused submit, so the boxes shake again for the same message.
  const [refusals, setRefusals] = useState(0);
  const [pending, startTransition] = useTransition();
  const [boxes, animate] = useAnimate<HTMLDivElement>();

  // A refused code shakes the boxes once: on a local refusal, and when the server sends an error.
  useEffect(() => {
    if (reduce || (!refusals && !error) || !boxes.current) return;
    animate(boxes.current, { x: [0, -7, 6, -4, 2, 0] }, { duration: 0.4, ease: EASE_HOUSE });
  }, [refusals, error, reduce, animate, boxes]);

  const shownError = localError ?? (editedSince ? null : error);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (code.length < CODE_LEN) {
      setLocalError(code ? "Codes are six letters and numbers." : "Type the code from the big screen.");
      setRefusals((n) => n + 1);
      return;
    }
    setLocalError(null);
    setEditedSince(false);
    startTransition(() => router.push(`/?code=${encodeURIComponent(code)}`));
  }

  return (
    <SurfGround>
      <main className="flex flex-1 items-center justify-center px-4 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1rem))] pt-[max(1rem,env(safe-area-inset-top))] sm:py-10">
        <motion.section
          aria-labelledby="join-title"
          initial={{ opacity: 0, y: reduce ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: EASE_HOUSE }}
          className={cn(surfCard, "max-w-[440px]")}
        >
          <div className="flex flex-col items-center text-center">
            <Rise i={1}>
              <Eyebrow dot>Design Heist · Live quiz</Eyebrow>
            </Rise>
            <Rise i={2} className="mt-3">
              <Heading
                as="h1"
                id="join-title"
                size="lg"
                script="imposter"
                align="center"
                className="text-[clamp(2.25rem,10.5vw,3rem)] leading-[1]"
              >
                Find the imposter image
              </Heading>
            </Rise>
            <Rise i={3} className="mt-3">
              <p className="max-w-[34ch] text-balance text-[0.9375rem] font-light leading-relaxed text-ink/70 sm:text-[1rem]">
                Each round hides an imposter image: a picture made by AI among real ones. Find it before the clock runs out.
              </p>
            </Rise>
          </div>

          <form action="/" method="get" onSubmit={submit} noValidate className="mt-7 flex flex-col gap-5">
            <Rise i={4}>
              <div ref={boxes}>
                <CodeInput
                  label="Game code"
                  name="code"
                  length={CODE_LEN}
                  value={code}
                  placeholder="ABC123"
                  onChange={(next) => {
                    setCode(next);
                    setLocalError(null);
                    setEditedSince(true);
                  }}
                  error={shownError ?? undefined}
                  hint={shownError ? undefined : "It's on the big screen."}
                  disabled={pending}
                />
              </div>
            </Rise>
            <Rise i={5}>
              <Button type="submit" tone="ink" size="lg" block loading={pending}>
                {pending ? "Finding your game" : "Join the room"}
              </Button>
            </Rise>
          </form>

          <Rise i={6} className="mt-6 flex justify-center border-t border-line pt-2">
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center gap-1 text-[0.875rem] font-light text-ink/65 underline-offset-4 hover:text-ink hover:underline"
            >
              Hosting? Open the console
              <ArrowUpRight aria-hidden className="size-3.5" strokeWidth={2} />
            </Link>
          </Rise>
        </motion.section>
      </main>
    </SurfGround>
  );
}
