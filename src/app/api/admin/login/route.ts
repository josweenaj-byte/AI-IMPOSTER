import { z } from "zod";

import { checkAdminCredentials, createAdminSession } from "@/lib/auth/admin";
import { clientIp, handle, HttpError, json, parseJson } from "@/lib/http";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";

const body = z.object({
  username: z.string().trim().min(1, "Enter the username.").max(64),
  password: z.string().min(1, "Enter the password.").max(256),
});

const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_SEC = 10 * 60;

/** Lowercased, NFKC-normalised username, so "Admin" and "ａｄｍｉｎ" share one counter. */
function loginKey(ip: string, username: string): string {
  return `login:${ip}:${username.normalize("NFKC").trim().toLowerCase()}`;
}

/**
 * 10 attempts per 10 minutes per IP + username, then 429. Keyed on both so one venue NAT (every
 * phone shares an IP) can't lock the host out by guessing other names. A successful login clears
 * the counter.
 */
export const POST = handle(async (req: Request) => {
  const { username, password } = await parseJson(req, body);
  const key = loginKey(clientIp(req), username);
  if (!(await rateLimit(key, LOGIN_LIMIT, LOGIN_WINDOW_SEC))) {
    throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Try again in 15 minutes.");
  }
  if (!(await checkAdminCredentials(username, password))) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Wrong username or password.");
  }
  await createAdminSession(username);
  await resetRateLimit(key);
  return json({ ok: true, username });
});
