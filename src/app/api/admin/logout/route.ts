import { clearAdminSession } from "@/lib/auth/admin";
import { handle, json } from "@/lib/http";

export const POST = handle(async () => {
  await clearAdminSession();
  return json({ ok: true });
});
