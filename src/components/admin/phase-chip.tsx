import { Chip, type ChipTone } from "@/components/ui";
import type { Phase } from "@/lib/game/types";
import { PHASE_LABEL } from "./format";

const TONE: Record<Phase, ChipTone> = {
  LOBBY: "neutral",
  QUESTION: "live",
  REVEAL: "blue",
  LEADERBOARD: "neutral",
  QUALIFICATION: "blue",
  FINALE_PODIUM: "ink",
};

/** The phase as a chip: a pulsing "live" chip while a question runs, quiet otherwise. */
export function PhaseChip({ phase, round, size = "md", className }: { phase: Phase; round?: number; size?: "sm" | "md"; className?: string }) {
  const showRound = round !== undefined && (phase === "QUESTION" || phase === "REVEAL");
  return (
    <Chip tone={TONE[phase]} size={size} className={className}>
      {PHASE_LABEL[phase]}
      {showRound && <span className="opacity-70">· R{round}</span>}
    </Chip>
  );
}
