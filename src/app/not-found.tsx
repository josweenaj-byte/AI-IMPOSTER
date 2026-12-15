import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Eyebrow, Heading, Lead } from "@/components/ui/typography";

export const metadata: Metadata = {
  title: "Page not found",
};

/** The branded 404 for unknown URLs and notFound() calls. */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-[clamp(1.25rem,4vw,3rem)] py-[clamp(4rem,12vh,8rem)] text-center">
      <Eyebrow dot>AI Imposter · BeachHack&apos;27</Eyebrow>
      <p aria-hidden className="mt-8 font-pixel text-[clamp(6rem,24vw,13rem)] font-medium leading-[0.85] text-blue">
        404
      </p>
      <Heading as="h1" size="xl" script="imposter" align="center" className="mt-6">
        This page is an imposter
      </Heading>
      <Lead className="mx-auto mt-5 text-center">
        Nothing real lives at this address. Check the game code, or head back and join from the start.
      </Lead>
      <Button href="/" size="lg" className="mt-9">
        Back to the start
      </Button>
    </main>
  );
}
