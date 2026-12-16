"use client";

import { Button, Eyebrow, Heading, Skeleton } from "@/components/ui";
import { SurfGround, surfCard, surfStage } from "@/components/ui/surf-ground";
import { cn } from "@/lib/cn";
import { Rise, Screen } from "./motion";

/** First paint while the session and the game state load. Same rhythm as the real screens. */
export function LoadingScreen() {
  return (
    <div aria-busy="true" aria-label="Loading the game" className="mx-auto flex w-full max-w-[30rem] flex-col gap-5 px-5 pt-24">
      <Skeleton className="h-4 w-32 rounded-full" />
      <Skeleton className="h-10 w-3/4 rounded-full" />
      <Skeleton className="mt-4 h-40 w-full rounded-panel" />
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  );
}

/** A dead end outside the game, on the front door's blue ground: what happened, and one way on. */
function OutsideCard({
  code,
  title,
  script,
  children,
  action,
}: {
  code: string;
  title: string;
  script: string;
  children: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <SurfGround>
      <div className={surfStage}>
        <Screen aria-labelledby="outside-title" className={cn(surfCard, "max-w-[440px] text-center")}>
          <Rise className="flex justify-center">
            <Eyebrow dot>Game {code}</Eyebrow>
          </Rise>
          <Rise i={1} className="mt-4">
            <Heading as="h1" id="outside-title" size="lg" script={script} align="center" className="text-[clamp(2rem,9vw,2.5rem)] leading-[1.02]">
              {title}
            </Heading>
          </Rise>
          <Rise i={2} className="mt-3">
            <p className="mx-auto max-w-[34ch] text-balance text-[0.9375rem] font-light leading-relaxed text-ink/70 sm:text-[1rem]">{children}</p>
          </Rise>
          <Rise i={3} className="mt-7 pb-3 sm:pb-4">
            {action}
          </Rise>
        </Screen>
      </div>
    </SurfGround>
  );
}

/** The host removed this player (or reset the game without keeping players). */
export function GoneScreen({ code, onRejoin }: { code: string; onRejoin: () => void }) {
  return (
    <OutsideCard
      code={code}
      title="Let's try that again"
      script="again"
      action={
        <Button tone="ink" size="lg" block onClick={onRejoin}>
          Join again
        </Button>
      }
    >
      You&apos;re no longer in this game. The host may have removed you or restarted the room. You can join again with a name.
    </OutsideCard>
  );
}

/** Someone opened a finished game without having played it. */
export function FinishedScreen({ code, name }: { code: string; name: string }) {
  return (
    <OutsideCard
      code={code}
      title="This one's over"
      script="over"
      action={
        <Button href="/" tone="ink" size="lg" block>
          Enter another code
        </Button>
      }
    >
      {name} has finished, so there&apos;s nothing left to join. Ask the host for the next game&apos;s code.
    </OutsideCard>
  );
}
