import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// DOTENV_FILE=.env.test npm run db:migrate targets the test branch.
config({ path: process.env.DOTENV_FILE ?? ".env.local", quiet: true });

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!,
  },
  strict: true,
});
