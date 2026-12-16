/**
 * Seeds the admin user from ADMIN_USERNAME / ADMIN_PASSWORD (stored only as a bcrypt hash).
 * The password must be a number PIN of ADMIN_PIN_LENGTH digits: the login page types it into
 * that many boxes, so anything else could never be entered there.
 * Re-running updates the password. Demo game seeding is added by `seedDemoGame` (scripts/demo.ts)
 * once the engine exists.
 *
 *   npm run seed          -> main branch (.env.local)
 *   npm run seed:test     -> test branch (.env.test)
 */
import { config } from "dotenv";

config({ path: process.env.DOTENV_FILE ?? ".env.local", quiet: true });

async function main() {
  const { default: bcrypt } = await import("bcryptjs");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { Pool } = await import("pg");
  const schema = await import("../src/lib/db/schema");

  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("Set ADMIN_USERNAME and ADMIN_PASSWORD");
  const { ADMIN_PIN_LENGTH, isAdminPin } = await import("../src/lib/auth/pin");
  if (!isAdminPin(password)) {
    throw new Error(`ADMIN_PASSWORD must be exactly ${ADMIN_PIN_LENGTH} digits (the login page takes a PIN)`);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });
  const hash = await bcrypt.hash(password, 12);
  await db
    .insert(schema.adminUser)
    .values({ username, password_hash: hash })
    .onConflictDoUpdate({ target: schema.adminUser.username, set: { password_hash: hash } });
  console.log(`Admin user "${username}" is ready.`);

  if (process.env.SEED_DEMO !== "0") {
    try {
      const demo = await import("./demo");
      await demo.seedDemoGame(db);
    } catch (err) {
      if ((err as { code?: string }).code === "ERR_MODULE_NOT_FOUND") {
        console.log("No demo seeder yet; skipping the demo game.");
      } else {
        throw err;
      }
    }
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
