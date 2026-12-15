import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { RealtimeRoot } from "@/components/live/RealtimeRoot";
import { NoGame } from "@/components/stage/no-game";
import { StageApp } from "@/components/stage/StageApp";
import { getEnv } from "@/lib/env";
import { normalizeGameCode } from "@/lib/game/codes";
import { getGameByCode } from "@/lib/game/engine";
import { leaderboardQuery, publicStateQuery, runLive } from "@/lib/game/live";

/**
 * The projector. Server side: resolve the game, render the first state and leaderboard (so the
 * stage paints without waiting on Realtime), build the join QR as SVG, and hand the Realtime
 * WebSocket URL (never the secret) to the client.
 */
export async function generateMetadata({ params }: PageProps<"/screen/[code]">): Promise<Metadata> {
  const code = normalizeGameCode((await params).code);
  return { title: code ? `Stage · ${code}` : "Stage" };
}

/** Origin the phones should open: the host the projector itself was loaded from. */
async function requestOrigin(): Promise<{ origin: string; host: string }> {
  const h = await headers();
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const rawHost = first(h.get("x-forwarded-host")) ?? first(h.get("host")) ?? "localhost:3000";
  // Only hostname[:port] characters, so a forged header can't smuggle anything into the QR.
  const host = /^[a-z0-9.\-:[\]]+$/i.test(rawHost) ? rawHost.toLowerCase() : "localhost:3000";
  // Vercel always sends x-forwarded-proto; a bare local dev server may not, and serves plain http.
  const proto = first(h.get("x-forwarded-proto")) === "https" ? "https" : "http";
  return { origin: `${proto}://${host}`, host };
}

export default async function ScreenPage({ params }: PageProps<"/screen/[code]">) {
  const raw = (await params).code;
  const code = normalizeGameCode(raw);
  const game = code ? await getGameByCode(code) : null;
  if (!code || !game) return <NoGame code={raw} />;

  const [[state], leaderboard, { origin, host }] = await Promise.all([
    runLive(publicStateQuery(game.id)),
    runLive(leaderboardQuery(game.id)),
    requestOrigin(),
  ]);

  const joinUrl = `${origin}/?code=${code}`;
  const qrSvg = await QRCode.toString(joinUrl, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#0a0a0a", light: "#ffffff" },
  });

  return (
    <RealtimeRoot url={getEnv().realtimeUrl}>
      <StageApp
        code={code}
        joinUrl={joinUrl}
        joinHost={host}
        qrSvg={qrSvg}
        initial={{ state: state ?? null, leaderboard }}
      />
    </RealtimeRoot>
  );
}
