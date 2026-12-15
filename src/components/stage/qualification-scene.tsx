"use client";

import { useMemo, useRef } from "react";
import { Avatar } from "@/components/ui/avatar";
import { PixelNumber } from "@/components/ui/pixel-number";
import type { PublicStateRow, RankedRow } from "@/lib/game/types";
import { EXPO, StageEyebrow, gsap, useGSAP } from "./stage-kit";

const BELOW_CUT = 3;

/**
 * Qualification: the finalists as big ink rows, then the cut line, then the next few players
 * just below it. The finalists arrive one by one, the cut line draws across, and the near misses
 * fade in last.
 */
export function QualificationScene({ state, rows, reduce }: { state: PublicStateRow; rows: RankedRow[]; reduce: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const count = state.public_settings.finalistCount;
  const { finalists, nearMiss } = useMemo(() => {
    const flagged = rows.filter((r) => r.qualified);
    const f = flagged.length > 0 ? flagged : rows.slice(0, count);
    const ids = new Set(f.map((r) => r.id));
    return { finalists: f, nearMiss: rows.filter((r) => !ids.has(r.id)).slice(0, BELOW_CUT) };
  }, [rows, count]);

  useGSAP(
    () => {
      if (reduce) {
        gsap.from("[data-in]", { opacity: 0, duration: 0.4, ease: "power1.out" });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-in='meta']", { y: 18, opacity: 0, duration: 0.7 })
        .from("[data-in='line']", { yPercent: 110, duration: 1.0, stagger: 0.08 }, 0.05)
        .from("[data-in='lead']", { y: 16, opacity: 0, duration: 0.7 }, 0.3)
        .from("[data-in='finalist']", { y: 40, opacity: 0, duration: 0.85, stagger: 0.12 }, 0.25)
        .from("[data-in='cut']", { scaleX: 0, duration: 0.9, ease: "expo.inOut" }, ">-0.2")
        .from("[data-in='cut-label']", { opacity: 0, y: 8, duration: 0.5 }, "<0.4")
        .from("[data-in='miss']", { opacity: 0, y: 16, duration: 0.6, stagger: 0.08 }, "<0.1");
    },
    { scope: root },
  );

  return (
    <div ref={root} className="absolute inset-0 grid grid-cols-[600px_1fr] gap-[72px] px-[72px] py-[64px]">
      <div className="flex flex-col">
        <div data-in="meta">
          <StageEyebrow>Qualification</StageEyebrow>
        </div>
        <h1 className="mt-12 font-light text-ink" style={{ fontSize: 150, lineHeight: 0.92, letterSpacing: "-0.055em" }}>
          <span className="block overflow-hidden pb-[0.06em]">
            <span data-in="line" className="block">
              Into the
            </span>
          </span>
          <span className="block overflow-hidden pb-[0.14em]">
            <span data-in="line" className="block">
              <span className="inline-block pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal text-pink-script">
                finale
              </span>
            </span>
          </span>
        </h1>
        <p data-in="lead" className="mt-8 max-w-[24ch] text-[30px] font-light leading-[1.3] tracking-[-0.015em] text-ink/70">
          The top {finalists.length || count} play the last round. Everyone else, keep watching and keep guessing.
        </p>
      </div>

      <div className="flex flex-col justify-center">
        <ol aria-label="Finalists" className="flex flex-col gap-3">
          {finalists.map((r, i) => (
            <li
              key={r.id}
              data-in="finalist"
              className="grid h-[104px] grid-cols-[84px_76px_1fr_auto] items-center gap-6 rounded-[26px] bg-ink px-7 text-white"
            >
              <span className="font-pixel text-[46px] leading-none text-pink">{String(i + 1).padStart(2, "0")}</span>
              <Avatar id={r.avatar} size={76} />
              <span className="truncate text-[42px] font-light tracking-[-0.03em]">{r.name}</span>
              <PixelNumber value={r.score} style={{ fontSize: 52 }} />
            </li>
          ))}
        </ol>

        <div className="relative my-7 flex items-center gap-5" aria-label="Cut line">
          <span data-in="cut-label" className="shrink-0 text-[18px] font-medium uppercase tracking-[0.16em] text-pink-deep">
            Cut line
          </span>
          <svg data-in="cut" aria-hidden className="h-1 flex-1 origin-left overflow-visible">
            <line x1="0" y1="2" x2="100%" y2="2" stroke="var(--color-pink)" strokeWidth="4" strokeDasharray="20 12" />
          </svg>
        </div>

        {nearMiss.length > 0 && (
          <ol aria-label="Just below the cut" className="flex flex-col">
            {nearMiss.map((r, i) => (
              <li
                key={r.id}
                data-in="miss"
                className="grid h-[72px] grid-cols-[84px_56px_1fr_auto] items-center gap-6 border-b border-line px-7 text-ink/60 last:border-b-0"
              >
                <span className="font-pixel text-[32px] leading-none">{String(finalists.length + i + 1).padStart(2, "0")}</span>
                <Avatar id={r.avatar} size={56} className="opacity-70" />
                <span className="truncate text-[30px] font-light tracking-[-0.02em]">{r.name}</span>
                <PixelNumber value={r.score} style={{ fontSize: 36 }} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
