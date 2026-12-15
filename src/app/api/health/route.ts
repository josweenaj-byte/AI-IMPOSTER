import { sql } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Liveness + database check. 503 when Postgres can't be reached. */
export const GET = handle(async () => {
  try {
    await getDb().execute(sql`SELECT 1`);
    return json({ ok: true, db: "ok" });
  } catch {
    return json({ ok: false, db: "unreachable" }, { status: 503 });
  }
});
