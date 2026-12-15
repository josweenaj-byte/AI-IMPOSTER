"use client";

import { Button, Eyebrow, Heading, Lead, Skeleton } from "@/components/ui";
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

/** The host removed this player (or reset the game without keeping players). */
export function GoneScreen({ code, onRejoin }: { code: string; onRejoin: () => void }) {
  return (
    <Screen className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col justify-center gap-5 px-5 py-16">
      <Rise>
        <Eyebrow dot>Game {code}</Eyebrow>
      </Rise>
      <Rise i={1}>
        <Heading as="h1" size="lg" script="again">
          Let&apos;s try that again
        </Heading>
      </Rise>
      <Rise i={2}>
        <Lead className="text-[1.0625rem]">
          You&apos;re no longer in this game. The host may have removed you or restarted the room. You can join again with a
          name.
        </Lead>
      </Rise>
      <Rise i={3} className="pt-3">
        <Button size="lg" block onClick={onRejoin}>
          Join again
        </Button>
      </Rise>
    </Screen>
  );
}

/** Someone opened a finished game without having played it. */
export function FinishedScreen({ code, name }: { code: string; name: string }) {
  return (
    <Screen className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col justify-center gap-5 px-5 py-16">
      <Rise>
        <Eyebrow dot>Game {code}</Eyebrow>
      </Rise>
      <Rise i={1}>
        <Heading as="h1" size="lg" script="over">
          This one&apos;s over
        </Heading>
      </Rise>
      <Rise i={2}>
        <Lead className="text-[1.0625rem]">
          {name} has finished, so there&apos;s nothing left to join. Ask the host for the next game&apos;s code.
        </Lead>
      </Rise>
      <Rise i={3} className="pt-3">
        <Button href="/" size="lg" block>
          Enter another code
        </Button>
      </Rise>
    </Screen>
  );
}
