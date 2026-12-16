"use client";

import { Avatar, Chip, PixelNumber } from "@/components/ui";
import type { LiveStatus } from "@/hooks/useGameLive";

/**
 * Connection status in one quiet chip. "Live" while Realtime is up; "Reconnecting" while the hook
 * has fallen back to polling (the game still updates every 2 s); "Offline" when even polling fails.
 * Nothing while the first connection is still being made.
 */
export function ConnectionChip({ status, className }: { status: LiveStatus; className?: string }) {
  if (status === "connecting") return null;
  if (status === "live")
    return (
      <Chip tone="live" size="sm" className={className}>
        Live
      </Chip>
    );
  if (status === "polling")
    return (
      <Chip tone="reconnecting" size="sm" announce className={className}>
        Reconnecting
      </Chip>
    );
  return (
    <Chip tone="offline" size="sm" announce className={className}>
      Offline
    </Chip>
  );
}

/** The strip at the top of every in-game screen: who you are, your score, the connection. */
export function PlayerBar({
  name,
  avatar,
  score,
  status,
  code,
}: {
  name: string;
  avatar: string;
  score: number | null;
  status: LiveStatus;
  code: string;
}) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-[2px]">
      <div className="mx-auto flex h-16 w-full max-w-[30rem] items-center gap-3 px-5 [@media(max-height:640px)]:h-14 [@media(max-height:640px)]:px-4">
        <Avatar id={avatar} size={36} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[0.9375rem] font-medium leading-tight tracking-[-0.01em]">{name}</span>
          <span className="font-pixel text-[0.6875rem] uppercase leading-tight tracking-[0.06em] text-ink/60">{code}</span>
        </div>
        {score !== null && (
          <span className="flex items-baseline gap-1.5" aria-label={`${score} points`}>
            <PixelNumber value={score} countUp size="sm" className="text-[1.125rem]" />
            <span aria-hidden className="text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-ink/60">
              pts
            </span>
          </span>
        )}
        <ConnectionChip status={status} />
      </div>
      <div aria-hidden className="mx-auto h-px w-full max-w-[30rem] bg-line" />
    </header>
  );
}
