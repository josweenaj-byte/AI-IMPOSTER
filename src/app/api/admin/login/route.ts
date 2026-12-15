import { z } from "zod";

import { checkAdminCredentials, createAdminSession } from "@/lib/auth/admin";
import { clientIp, handle, HttpError, json, parseJson } from "@/lib/http";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";

const body = z.object({
  username: z.string().trim().min(1, "Enter the username.").max(64),
  password: z.string().min(1, "Enter the password.").max(256),
});

/** 10 attempts per 15 minutes per IP, then 429. A successful login clears the counter. */
export const POST = handle(async (req: Request) => {
  const key = `login:${clientIp(req)}`;
  if (!(await rateLimit(key, 10, 15 * 60))) {
    throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Try again in 15 minutes.");
  }
  const { username, password } = await parseJson(req, body);
  if (!(await checkAdminCredentials(username, password))) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Wrong username or password.");
  }
  await createAdminSession(username);
  await resetRateLimit(key);
  return json({ ok: true, username });
});
