"use client";

import { useRef } from "react";
import { Avatar } from "@/components/ui/avatar";
import { PixelNumber } from "@/components/ui/pixel-number";
import { cn } from "@/lib/cn";
import { podiumPool } from "@/lib/game/rules";
import type { RankedRow } from "@/lib/game/types";
import { EXPO, StageEyebrow, gsap, useGSAP } from "./stage-kit";

type Place = 1 | 2 | 3;

const BLOCK: Record<Place, { height: number; tone: string; number: string }> = {
  1: { height: 400, tone: "bg-pink text-ink", number: "text-ink" },
  2: { height: 300, tone: "bg-blue text-white", number: "text-white" },
  3: { height: 224, tone: "bg-white text-ink", number: "text-ink" },
};

const CONFETTI_COLORS = ["#1a4ff1", "#fb87d0", "#ffffff", "#fcabde"];

/**
 * The podium on ink: 2nd, 1st, 3rd. The blocks rise from the floor in reverse order (third,
 * second, then first), each winner pops in on top of their block, and confetti fires as the
 * winner lands. Reduced motion: a fade and no confetti.
 */
export function PodiumScene({ rows, reduce }: { rows: RankedRow[]; reduce: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  // Finalists only (same pool as the phones), so a host-removed finalist never takes a step.
  const winners = podiumPool(rows).slice(0, 3);
  const order: Place[] = winners.length >= 3 ? [2, 1, 3] : winners.length === 2 ? [2, 1] : [1];

  useGSAP(
    () => {
      if (reduce) {
        gsap.from("[data-in]", { opacity: 0, duration: 0.5, ease: "power1.out" });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-in='meta']", { y: 18, opacity: 0, duration: 0.7 })
        .from("[data-in='line']", { yPercent: 110, duration: 1.0, stagger: 0.08 }, 0.05);
      const at: Record<Place, number> = { 3: 0.35, 2: 0.75, 1: 1.2 };
      for (const place of [3, 2, 1] as Place[]) {
        if (!winners[place - 1]) continue;
        tl.from(`[data-block='${place}']`, { yPercent: 100, duration: 1.0, ease: "expo.out" }, at[place])
          .from(`[data-person='${place}']`, { y: 60, opacity: 0, duration: 0.9 }, at[place] + 0.25)
          .from(`[data-person='${place}'] [data-avatar]`, { scale: 0.6, duration: 0.8, ease: "back.out(1.8)" }, at[place] + 0.3);
      }

      const first = root.current?.querySelector<HTMLElement>("[data-block='1']");
      if (!first) return;
      let fire: ((opts: Record<string, unknown>) => unknown) | null = null;
      let reset: (() => void) | null = null;
      let cancelled = false;
      import("canvas-confetti").then((mod) => {
        if (cancelled) return;
        fire = mod.default as unknown as (opts: Record<string, unknown>) => unknown;
        reset = mod.default.reset;
      });
      const burst = () => {
        if (!fire) return;
        const r = first.getBoundingClientRect();
        const x = (r.left + r.width / 2) / window.innerWidth;
        const y = r.top / window.innerHeight;
        const base = { colors: CONFETTI_COLORS, disableForReducedMotion: true, scalar: 1.25, ticks: 260, zIndex: 40 };
        fire({ ...base, particleCount: 160, spread: 75, startVelocity: 58, origin: { x, y } });
        setTimeout(() => {
          fire?.({ ...base, particleCount: 90, angle: 60, spread: 60, startVelocity: 70, origin: { x: 0, y: 0.95 } });
          fire?.({ ...base, particleCount: 90, angle: 120, spread: 60, startVelocity: 70, origin: { x: 1, y: 0.95 } });
        }, 450);
      };
      tl.call(burst, [], at[1] + 0.55);
      return () => {
        cancelled = true;
        reset?.();
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} className="absolute inset-0 flex flex-col items-center text-white">
      <div className="mt-[64px] flex flex-col items-center">
        <div data-in="meta">
          <StageEyebrow tone="ink">AI Imposter · BeachHack&apos;27</StageEyebrow>
        </div>
        <h1 className="mt-8 text-center font-light" style={{ fontSize: 150, lineHeight: 0.92, letterSpacing: "-0.055em" }}>
          <span className="block overflow-hidden pb-[0.14em]">
            <span data-in="line" className="block">
              The{" "}
              <span className="inline-block pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal text-pink">
                winners
              </span>
            </span>
          </span>
        </h1>
      </div>

      {winners.length === 0 ? (
        <p className="mt-24 text-[40px] font-light text-white/60">No players this time.</p>
      ) : (
        <div className="mt-auto flex items-end justify-center gap-8">
          {order.map((place) => {
            const p = winners[place - 1];
            const b = BLOCK[place];
            return (
              <div key={place} className="flex w-[460px] flex-col items-center">
                <div data-person={place} className="flex flex-col items-center text-center">
                  <span data-avatar className="block rounded-full ring-[6px] ring-ink">
                    <Avatar id={p.avatar} size={place === 1 ? 168 : 136} label={p.name} />
                  </span>
                  <p className={cn("mt-5 max-w-[420px] truncate font-light tracking-[-0.03em]", place === 1 ? "text-[52px]" : "text-[42px]")}>
                    {p.name}
                  </p>
                  <p className="mt-2 flex items-baseline gap-3">
                    <PixelNumber value={p.display_score} style={{ fontSize: place === 1 ? 60 : 48 }} className="text-white" />
                    <span className="text-[18px] font-medium uppercase tracking-[0.14em] text-white/55">points</span>
                  </p>
                </div>
                <div
                  data-block={place}
                  className={cn("mt-8 flex w-full justify-center rounded-t-[40px] pt-6", b.tone)}
                  style={{ height: b.height }}
                >
                  <span className={cn("font-pixel font-medium leading-none", b.number)} style={{ fontSize: place === 1 ? 220 : 170 }}>
                    {place}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
