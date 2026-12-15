import { config } from "dotenv";

// Integration tests always run against the Neon `test` branch, never `main`.
config({ path: ".env.test", override: true, quiet: true });
if (!process.env.DATABASE_URL?.includes("ep-twilight-union")) {
  throw new Error("Integration tests must use the test branch (.env.test)");
}
