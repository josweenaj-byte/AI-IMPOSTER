import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Server clock for useServerClock (offset = now - midpoint of the request). */
export const GET = handle(async () => json({ now: Date.now() }));
