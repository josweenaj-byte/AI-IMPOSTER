import "server-only";

/**
 * Server env, read lazily: `next build` imports modules without runtime secrets, so nothing here
 * may run at module scope.
 */
export type Env = {
  databaseUrl: string;
  realtimeUrl: string;
  realtimeSecret: string;
  database: string;
  sessionSecret: Uint8Array;
  playerTokenSecret: Uint8Array;
  imageTokenSecret: Uint8Array;
};

let cached: Env | undefined;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function secret(name: string): Uint8Array {
  const value = required(name);
  if (value.length < 32) throw new Error(`${name} must be at least 32 characters`);
  return new TextEncoder().encode(value);
}

export function getEnv(): Env {
  if (cached) return cached;
  const databaseUrl = required("DATABASE_URL");
  cached = {
    databaseUrl,
    realtimeUrl: required("NEON_REALTIME_URL"),
    realtimeSecret: required("NEON_REALTIME_SECRET"),
    database: new URL(databaseUrl).pathname.slice(1) || "neondb",
    sessionSecret: secret("SESSION_SECRET"),
    playerTokenSecret: secret("PLAYER_TOKEN_SECRET"),
    imageTokenSecret: secret("IMAGE_TOKEN_SECRET"),
  };
  return cached;
}
