"use client";

import { createRealtimeClient } from "@neon/realtime/client";
// @neon/realtime-react ships without a "use client" directive: import it only from client modules.
import { RealtimeProvider } from "@neon/realtime-react";
import { useState, type ReactNode } from "react";

/**
 * One Realtime client per page. Render it once around everything that calls useGameLive, and pass
 * the WebSocket URL from a Server Component (`getEnv().realtimeUrl`) — the browser never sees the
 * secret, only this URL and sealed queries. Creating the client doesn't connect, so SSR is safe.
 *
 * Default parsers (node-postgres compatible) on purpose: live queries are raw SQL and the server
 * runs the same SQL through plain `pg`, so server rows and live rows decode identically.
 */
export function RealtimeRoot({ url, children }: { url: string; children: ReactNode }) {
  const [client] = useState(() => createRealtimeClient({ url }));
  return <RealtimeProvider client={client}>{children}</RealtimeProvider>;
}
