import "server-only";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

import { getDb } from "../db/client";
import { adminUser } from "../db/schema";
import { getEnv } from "../env";
import { HttpError } from "../http";

export const ADMIN_COOKIE = "ai_admin";
const SESSION_HOURS = 12;
let dummyHash: string | undefined;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Checks credentials against the admin_user table. Constant-ish time for unknown users. */
export async function checkAdminCredentials(username: string, password: string): Promise<boolean> {
  const [row] = await getDb().select().from(adminUser).where(eq(adminUser.username, username)).limit(1);
  // Compare against a dummy hash for unknown users so timing doesn't reveal usernames.
  dummyHash ??= await hashPassword("not-a-real-password");
  const ok = await verifyPassword(password, row?.password_hash ?? dummyHash);
  return Boolean(row) && ok;
}

export async function signAdminToken(username: string): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(username)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(getEnv().sessionSecret);
}

export async function verifyAdminToken(token: string | undefined): Promise<{ username: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getEnv().sessionSecret, { algorithms: ["HS256"] });
    if (payload.role !== "admin" || typeof payload.sub !== "string") return null;
    return { username: payload.sub };
  } catch {
    return null;
  }
}

export async function createAdminSession(username: string): Promise<void> {
  const token = await signAdminToken(username);
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function clearAdminSession(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function getAdmin(): Promise<{ username: string } | null> {
  return verifyAdminToken((await cookies()).get(ADMIN_COOKIE)?.value);
}

/** Use first in every admin Route Handler and Server Component data path. */
export async function requireAdmin(): Promise<{ username: string }> {
  const admin = await getAdmin();
  if (!admin) throw new HttpError(401, "UNAUTHENTICATED", "Sign in as admin first.");
  return admin;
}
