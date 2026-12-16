/**
 * Shown on /screen/CODE when no game has that code. A plain responsive page (not the scaled 16:9
 * canvas): it is read by the host setting up, not by the hall.
 */
export function NoGame({ code }: { code: string }) {
  const shown = code.slice(0, 12).toUpperCase();
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center px-[clamp(1.5rem,5vw,4rem)] py-16 text-center">
      <p className="inline-flex items-center gap-3 font-pixel text-[clamp(0.875rem,1.2vw,1.125rem)] uppercase leading-none tracking-[0.04em] text-ink">
        <span aria-hidden className="size-[0.5em] bg-pink" />
        Design Heist · Stage
      </p>
      <p
        aria-hidden
        className="mt-10 font-pixel text-[clamp(4.5rem,14vw,12rem)] font-medium leading-[0.85] text-blue line-through decoration-pink decoration-[0.08em]"
      >
        {shown || "?"}
      </p>
      <h1 className="mt-10 text-balance text-[clamp(2.5rem,6vw,5.5rem)] font-light leading-[0.98] tracking-[-0.05em] text-ink">
        No game at this{" "}
        <span className="inline-block pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal text-pink-script">
          code
        </span>
      </h1>
      <p className="mt-6 max-w-[44ch] text-pretty text-[clamp(1.0625rem,1.5vw,1.375rem)] font-light leading-[1.45] text-ink/70">
        Check the code in the admin console. Each game&apos;s stage lives at /screen/ followed by its six-character
        code.
      </p>
    </main>
  );
}
