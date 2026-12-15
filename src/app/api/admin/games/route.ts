import { z } from "zod";

import { requireAdmin } from "@/lib/auth/admin";
import { createGame, listGames } from "@/lib/game/engine";
import { handle, json, parseJson } from "@/lib/http";

const createBody = z.object({
  name: z.string().trim().min(1, "Give the game a name.").max(80),
  rehearsal: z.boolean().optional(),
});

export const GET = handle(async () => {
  await requireAdmin();
  return json({ games: await listGames() });
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const input = await parseJson(req, createBody);
  const g = await createGame(input);
  return json({ game: { id: g.id, code: g.code, name: g.name, rehearsal: g.rehearsal } }, { status: 201 });
});
