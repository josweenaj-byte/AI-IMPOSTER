import Image from "next/image";
import { cn } from "@/lib/cn";
import surf from "../../../public/art/surf.svg";

/**
 * The Design Heist blue ground with the surf along its foot. One white card sits on it, centred
 * (the join screen and the host sign-in).
 *
 * The surf is imported, not linked, so the build gives it a hashed, immutable URL; it is the screen's
 * largest paint, so it is preloaded. It never takes pointer events and is hidden from screen readers.
 */
export function SurfGround({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate flex min-h-svh flex-1 flex-col overflow-clip bg-blue", className)}>
      <Image
        src={surf}
        alt=""
        aria-hidden
        width={1080}
        height={382}
        preload
        fetchPriority="high"
        className="pointer-events-none absolute bottom-0 left-1/2 -z-10 h-auto w-[max(100%,760px)] max-w-none -translate-x-1/2 select-none animate-surf-in motion-reduce:animate-none"
      />
      {children}
    </div>
  );
}

/** The white card on the blue ground. Rounder and roomier from `sm`. */
export const surfCard =
  "w-full rounded-[28px] bg-white px-5 pb-4 pt-7 [@media(max-height:640px)]:pt-5 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.5)] sm:rounded-[32px] sm:px-9 sm:pb-5 sm:pt-9";

/** Centres one card on the blue ground, clear of the notch and the home bar. Put it inside SurfGround. */
export const surfStage =
  "flex flex-1 items-center justify-center px-4 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1rem))] pt-[max(1rem,env(safe-area-inset-top))] sm:py-10 [@media(max-height:640px)]:px-3 [@media(max-height:640px)]:pb-[max(0.75rem,env(safe-area-inset-bottom))] [@media(max-height:640px)]:pt-[max(0.75rem,env(safe-area-inset-top))]";
