import "server-only";

import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getEnv } from "../env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** A transaction handle, accepted anywhere a Db is. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __aiImposterPool?: Pool; __aiImposterDb?: Db };

/** One pooled client per server instance (survives dev hot reloads). */
export function getDb(): Db {
  if (globalForDb.__aiImposterDb) return globalForDb.__aiImposterDb;
  const pool = new Pool({
    connectionString: getEnv().databaseUrl,
    // Neon's pooled endpoint (PgBouncer) multiplexes these; 20 lets 30 phones answer in parallel.
    max: 20,
    idleTimeoutMillis: 10_000,
    // Fail a request fast instead of hanging it when the pool or Neon is stuck.
    connectionTimeoutMillis: 5_000,
  });
  // An idle client that errors (Neon restarts, network blips) emits on the pool; without a listener
  // that error would crash the process. The broken client is discarded and the next query reconnects.
  pool.on("error", (err) => console.error("[db] idle client error", err.message));
  // Vercel Fluid compute: keep the instance alive long enough to close idle clients before it is
  // suspended, so suspended instances don't leak connections. A no-op outside Vercel.
  attachDatabasePool(pool);
  globalForDb.__aiImposterPool = pool;
  globalForDb.__aiImposterDb = drizzle(pool, { schema });
  return globalForDb.__aiImposterDb;
}

/** The underlying pg Pool (plain `pg` parsers), used to run live queries with Realtime-identical rows. */
export function getPool(): Pool {
  getDb();
  return globalForDb.__aiImposterPool!;
}

/** For scripts and tests that must exit cleanly. */
export async function closeDb(): Promise<void> {
  await globalForDb.__aiImposterPool?.end();
  globalForDb.__aiImposterPool = undefined;
  globalForDb.__aiImposterDb = undefined;
}
