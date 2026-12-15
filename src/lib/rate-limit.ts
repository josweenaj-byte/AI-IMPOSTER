import "server-only";

import { sql } from "drizzle-orm";

import { getDb } from "./db/client";

/**
 * Fixed-window limiter backed by Postgres, so it holds across Vercel instances.
 * Returns true when the call is allowed.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const db = getDb();
  const result = await db.execute<{ count: number }>(sql`
    INSERT INTO rate_limit (key, count, window_start)
    VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limit.window_start < now() - make_interval(secs => ${windowSec})
                   THEN 1 ELSE rate_limit.count + 1 END,
      window_start = CASE WHEN rate_limit.window_start < now() - make_interval(secs => ${windowSec})
                   THEN now() ELSE rate_limit.window_start END
    RETURNING count
  `);
  return Number(result.rows[0]?.count ?? 0) <= limit;
}

export async function resetRateLimit(key: string): Promise<void> {
  await getDb().execute(sql`DELETE FROM rate_limit WHERE key = ${key}`);
}
