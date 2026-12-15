import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { getDb } from "./db/client";

/**
 * Fixed-window limiter backed by Postgres, so it holds across Vercel instances.
 *
 * `rateLimitHit` is the bare statement (`… RETURNING count`), so a hot path can run it as a CTE in
 * the same round trip as its real query (see engine.tickByCode).
 */
export function rateLimitHit(key: string, windowSec: number): SQL {
  return sql`
    INSERT INTO rate_limit (key, count, window_start)
    VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limit.window_start < now() - make_interval(secs => ${windowSec})
                   THEN 1 ELSE rate_limit.count + 1 END,
      window_start = CASE WHEN rate_limit.window_start < now() - make_interval(secs => ${windowSec})
                   THEN now() ELSE rate_limit.window_start END
    RETURNING count`;
}

/** Returns true when the call is allowed. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const result = await getDb().execute<{ count: number }>(rateLimitHit(key, windowSec));
  return Number(result.rows[0]?.count ?? 0) <= limit;
}

export async function resetRateLimit(key: string): Promise<void> {
  await getDb().execute(sql`DELETE FROM rate_limit WHERE key = ${key}`);
}
