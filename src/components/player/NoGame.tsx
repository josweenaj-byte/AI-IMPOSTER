import { Button, Eyebrow, Heading, Lead } from "@/components/ui";

/** /play/CODE for a code that isn't a game: say so plainly and offer the way back. */
export function NoGame({ code }: { code: string }) {
  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col justify-center gap-5 px-5 py-16">
      <Eyebrow dot>AI Imposter</Eyebrow>
      <p aria-hidden className="font-pixel text-[clamp(3rem,16vw,4.5rem)] leading-none tracking-[0.04em] text-blue">
        {code || "??????"}
      </p>
      <Heading as="h1" size="lg" script="code">
        No game with that code
      </Heading>
      <Lead className="text-[1.0625rem]">
        Check the code on the big screen and try again. Codes are six letters and numbers.
      </Lead>
      <Button href={code ? `/?code=${encodeURIComponent(code)}` : "/"} size="lg" block className="mt-3">
        Enter the code again
      </Button>
    </main>
  );
}
