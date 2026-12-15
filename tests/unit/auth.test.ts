// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.DATABASE_URL ??= "postgres://u:p@localhost/db";
  process.env.NEON_REALTIME_URL ??= "https://example.invalid/";
  process.env.NEON_REALTIME_SECRET ??= "x";
  process.env.SESSION_SECRET ??= "s".repeat(40);
  process.env.PLAYER_TOKEN_SECRET ??= "p".repeat(40);
  process.env.IMAGE_TOKEN_SECRET ??= "i".repeat(40);
});

describe("player tokens", () => {
  it("verify only for their own game and reject tampering", async () => {
    const { signPlayerToken, verifyPlayerToken } = await import("@/lib/auth/player");
    const token = await signPlayerToken({ gameId: "g1", playerId: "p1" });
    expect(await verifyPlayerToken(token, "g1")).toEqual({ playerId: "p1" });
    expect(await verifyPlayerToken(token, "g2")).toBeNull();
    const [h, , s] = token.split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ gid: "g1", sub: "someone-else" })).toString("base64url")}.${s}`;
    expect(await verifyPlayerToken(forged, "g1")).toBeNull();
    expect(await verifyPlayerToken("garbage", "g1")).toBeNull();
  });
});

describe("admin password", () => {
  it("accepts 11216 and rejects anything else", async () => {
    const { hashPassword, verifyPassword } = await import("@/lib/auth/admin");
    const hash = await hashPassword("11216");
    expect(await verifyPassword("11216", hash)).toBe(true);
    expect(await verifyPassword("11215", hash)).toBe(false);
  }, 20_000);
  it("admin session tokens round-trip and reject garbage", async () => {
    const { signAdminToken, verifyAdminToken } = await import("@/lib/auth/admin");
    const t = await signAdminToken("admin");
    expect(await verifyAdminToken(t)).toEqual({ username: "admin" });
    expect(await verifyAdminToken(t + "x")).toBeNull();
    expect(await verifyAdminToken(undefined)).toBeNull();
  });
});
