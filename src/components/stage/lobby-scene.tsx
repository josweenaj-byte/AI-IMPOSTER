"use client";

import { useMemo, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Avatar } from "@/components/ui/avatar";
import { PixelNumber } from "@/components/ui/pixel-number";
import { cn } from "@/lib/cn";
import type { PublicStateRow, RankedRow } from "@/lib/game/types";
import { EXPO, StageEyebrow, gsap, useGSAP } from "./stage-kit";

/**
 * Lobby: the title on the left with the players who have joined, the join panel on the right
 * (QR, short URL, code). The QR is the biggest thing on screen: people scan it from their seats.
 */
export function LobbyScene({
  state,
  players,
  joinUrl,
  joinHost,
  qrSvg,
  reduce,
}: {
  state: PublicStateRow;
  players: RankedRow[];
  joinUrl: string;
  joinHost: string;
  qrSvg: string;
  reduce: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const joined = useMemo(
    () => [...players].sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime()),
    [players],
  );
  const count = Math.max(state.player_count, joined.length);

  useGSAP(
    () => {
      if (reduce) {
        gsap.from("[data-in]", { opacity: 0, duration: 0.4, ease: "power1.out" });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EXPO } });
      tl.from("[data-in='eyebrow']", { y: 16, opacity: 0, duration: 0.7 })
        .from("[data-in='line']", { yPercent: 110, duration: 1.1, stagger: 0.09 }, 0.05)
        .from("[data-in='lead']", { y: 20, opacity: 0, duration: 0.8 }, 0.35)
        .from("[data-in='panel']", { clipPath: "inset(100% 0% 0% 0% round 40px)", duration: 1.2, ease: "expo.inOut" }, 0)
        .from("[data-in='qr']", { scale: 0.92, opacity: 0, duration: 0.9 }, 0.55)
        .from("[data-in='code'] > span", { yPercent: 60, opacity: 0, duration: 0.7, stagger: 0.05 }, 0.7)
        .from("[data-in='url']", { y: 14, opacity: 0, duration: 0.7 }, 0.8)
        .from("[data-in='players']", { y: 24, opacity: 0, duration: 0.8 }, 0.45);
    },
    { scope: root },
  );

  return (
    <div ref={root} className="absolute inset-0 grid grid-cols-[1fr_688px] grid-rows-[100%] gap-[72px] p-[72px]">
      {/* Left: title and the room */}
      <div className="flex min-h-0 min-w-0 flex-col">
        <div data-in="eyebrow" className="flex items-center gap-5">
          <StageEyebrow>{state.name} · Design Heist</StageEyebrow>
          {state.rehearsal && (
            <span className="inline-flex h-10 items-center rounded-full bg-pink px-5 text-[18px] font-medium text-ink">Rehearsal</span>
          )}
        </div>

        <h1 className="mt-10 font-light text-ink" style={{ fontSize: 156, lineHeight: 0.9, letterSpacing: "-0.055em" }}>
          <span className="block overflow-hidden pb-[0.06em]">
            <span data-in="line" className="block">
              Find the
            </span>
          </span>
          <span className="block overflow-hidden pb-[0.12em]">
            <span data-in="line" className="block">
              <span className="inline-block pr-[0.06em] font-script text-[1.15em] font-normal leading-[0.9] tracking-normal text-pink-script">
                imposter
              </span>{" "}
              image
            </span>
          </span>
        </h1>

        {/* Past two rows of names the room needs the space for its faces more than the strapline. */}
        {count <= 8 && (
          <p data-in="lead" className="mt-5 max-w-[34ch] text-[29px] font-light leading-[1.3] tracking-[-0.015em] text-ink/70">
            Each round hides an imposter image: a picture made by AI among real ones. Find it before the clock runs out.
          </p>
        )}

        <div data-in="players" className="mt-auto flex min-h-0 flex-col">
          <div className="flex items-end gap-5 border-t border-line pt-7">
            <PixelNumber value={count} countUp style={{ fontSize: 92 }} className="text-blue" />
            <div className="pb-1">
              <p className="text-[30px] font-light leading-tight tracking-[-0.02em] text-ink">
                {count === 1 ? "player is in" : "players are in"}
              </p>
              <p className="text-[18px] font-medium uppercase tracking-[0.14em] text-ink/60">Everyone&apos;s welcome</p>
            </div>
          </div>
          <PlayerWall players={joined} reduce={reduce} />
        </div>
      </div>

      {/* Right: how to join */}
      <div
        data-in="panel"
        className="relative flex flex-col items-center justify-between rounded-[40px] bg-blue px-14 pb-12 pt-12 text-white"
      >
        <p className="self-start text-[18px] font-medium uppercase tracking-[0.16em] text-white/85">Scan to join</p>
        <div data-in="qr" className="rounded-[32px] bg-white p-8">
          <div
            role="img"
            aria-label={`QR code that opens ${joinUrl}`}
            className="size-[452px] [&>svg]:block [&>svg]:size-full"
            // Generated on the server by `qrcode` from our own join URL.
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
        </div>
        <div className="flex w-full flex-col items-center gap-4">
          <p data-in="url" className="text-[26px] font-light tracking-[-0.01em] text-white/85">
            or open <span className="font-medium text-white">{joinHost}</span> and enter
          </p>
          <p data-in="code" role="group" aria-label={`Game code ${state.code}`} className="flex gap-[0.04em] font-pixel font-medium leading-[0.85] text-white" style={{ fontSize: 148 }}>
            {state.code.split("").map((ch, i) => (
              <span key={i} aria-hidden className="inline-block">
                {ch}
              </span>
            ))}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Name pills while the room is this small; a bigger room shows faces only. */
const NAMES_MAX = 20;
/** Faces that fit the wall (5 rows of 16 on the 1920 stage); past that, one pill counts the rest. */
const WALL_MAX = 75;

/**
 * Joined players, newest last; each one springs in as they join. Up to 15 players get roomy name
 * pills, up to NAMES_MAX compact ones, and a bigger room faces only (names stay for screen
 * readers). There is no player cap, so past WALL_MAX the wall keeps the newest arrivals and a
 * "+N more" pill stands for everyone else.
 */
function PlayerWall({ players, reduce }: { players: RankedRow[]; reduce: boolean }) {
  const compact = players.length > 15;
  const faces = players.length > NAMES_MAX;
  // Exactly WALL_MAX all fit; one more and the oldest give way to the count pill.
  const hidden = players.length > WALL_MAX ? players.length - (WALL_MAX - 1) : 0;
  const shown = hidden > 0 ? players.slice(hidden) : players;
  if (players.length === 0) {
    return (
      <p className="mt-8 flex items-center gap-4 text-[28px] font-light text-ink/60">
        <span aria-hidden className="relative grid size-3 place-items-center">
          <span className="absolute inset-0 rounded-full bg-pink motion-safe:animate-live" />
          <span className="relative size-3 rounded-full bg-pink" />
        </span>
        Waiting for the first player…
      </p>
    );
  }
  return (
    <ul aria-label="Players in the game" className={cn("mt-6 flex min-h-0 flex-wrap content-start overflow-hidden", compact ? "gap-2" : "gap-3")}>
      <AnimatePresence initial={false}>
        {hidden > 0 && (
          <motion.li
            key="more"
            layout={!reduce}
            className="flex h-[52px] items-center rounded-full bg-ink px-5 text-[21px] font-medium tracking-[-0.015em] text-white"
          >
            +{hidden} more
          </motion.li>
        )}
        {shown.map((p) => (
          <motion.li
            key={p.id}
            layout={!reduce}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            transition={reduce ? { duration: 0.25 } : { type: "spring", stiffness: 320, damping: 24 }}
            className={cn(
              "flex items-center rounded-full bg-paper-dim",
              faces ? "size-[52px] justify-center" : compact ? "h-[52px] gap-2.5 py-[5px] pl-[5px] pr-5" : "h-[64px] gap-3 py-[7px] pl-[7px] pr-6",
            )}
          >
            <Avatar id={p.avatar} size={compact ? 42 : 50} />
            <span
              className={cn(
                faces ? "sr-only" : "max-w-[14ch] truncate font-normal tracking-[-0.015em] text-ink",
                !faces && (compact ? "text-[21px]" : "text-[25px]"),
              )}
            >
              {p.name}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
