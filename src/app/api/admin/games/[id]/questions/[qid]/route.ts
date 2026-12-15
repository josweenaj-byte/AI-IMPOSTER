import { gameFromId, isUuid } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { deleteQuestion } from "@/lib/game/engine";
import { handle, HttpError, json } from "@/lib/http";

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string; qid: string }> }) => {
  await requireAdmin();
  const { id, qid } = await ctx.params;
  const g = await gameFromId(id);
  if (!isUuid(qid)) throw new HttpError(404, "QUESTION_NOT_FOUND", "That question isn't in this game.");
  await deleteQuestion(g.id, qid);
  return json({ ok: true });
});
