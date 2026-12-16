import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { HomeJoin } from "@/components/player/HomeJoin";
import { normalizeGameCode } from "@/lib/game/codes";
import { getGameByCode } from "@/lib/game/engine";

// The phone's status bar matches the blue ground.
export const viewport: Viewport = { themeColor: "#1a4ff1" };

/**
 * The front door. `/?code=XXXXXX` (from the QR on the big screen, or this page's own form) goes
 * straight to /play/XXXXXX when that game exists; otherwise the page explains what's wrong with the
 * code still in the box.
 */
export default async function Home(props: PageProps<"/">) {
  const params = await props.searchParams;
  const raw = Array.isArray(params.code) ? params.code[0] : params.code;
  const typed = (raw ?? "").trim().toUpperCase().slice(0, 12);

  let error: string | null = null;
  if (raw !== undefined) {
    const code = normalizeGameCode(raw);
    if (!code) {
      error = typed ? "That doesn't look like a game code. It's six letters and numbers." : "Type the code from the big screen.";
    } else if (await getGameByCode(code)) {
      redirect(`/play/${code}`);
    } else {
      error = `No game with code ${code}. Check the big screen and try again.`;
    }
  }

  return <HomeJoin initialCode={typed.replace(/[^A-Z0-9]/g, "").slice(0, 8)} error={error} />;
}
