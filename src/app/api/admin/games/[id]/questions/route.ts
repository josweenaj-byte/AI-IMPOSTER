import { z } from "zod";

import { gameFromId, parseWith, type IdParams } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { createQuestion, reorderQuestions } from "@/lib/game/engine";
import { adminQuestionsQuery, runLive } from "@/lib/game/live";
import { handle, HttpError, json, parseJson } from "@/lib/http";

const MAX_BODY = 18 * 1024 * 1024;

const fields = z.object({
  round: z.coerce.number().int().min(1).max(4),
  prompt: z.string().max(300).optional(),
  explanation: z.string().max(1000).optional(),
  correctAnswer: z.enum(["AI", "HUMAN"]).optional(),
  aiIndex: z.coerce.number().int().min(0).max(3).optional(),
  /** Every AI image's index, comma-separated ("0,2"); "none" when no image is AI. */
  aiIndexes: z
    .string()
    .regex(/^(none|[0-3](,[0-3]){0,3})$/)
    .transform((v) => (v === "none" ? [] : v.split(",").map(Number)))
    .optional(),
});

const reorder = z.object({ round: z.number().int().min(1).max(4), order: z.array(z.uuid()).max(200) });

export const GET = handle(async (_req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  return json({ questions: await runLive(adminQuestionsQuery(g.id)) });
});

/**
 * Multipart: round, prompt?, explanation?, correctAnswer (rounds 1/4), aiIndexes (rounds 2/3:
 * "0,2", or "none"; the older single aiIndex still works),
 * files under `images` (or `images[]`) in display order.
 */
export const POST = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) throw new HttpError(413, "UPLOAD_TOO_LARGE", "That upload is too large.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "INVALID_FORM", "Send the question as multipart form data.");
  }
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v !== "" ? v : undefined;
  };
  const input = parseWith(fields, {
    round: text("round"),
    prompt: text("prompt"),
    explanation: text("explanation"),
    correctAnswer: text("correctAnswer"),
    aiIndex: text("aiIndex"),
    aiIndexes: text("aiIndexes"),
  });
  const files = [...form.getAll("images"), ...form.getAll("images[]")].filter((f): f is File => typeof f !== "string");
  const buffers = await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer())));
  const created = await createQuestion(g.id, input, buffers);
  return json({ question: created }, { status: 201 });
});

/** Reorder one round: `{round, order: [questionId…]}` listing every question of that round. */
export const PATCH = handle(async (req: Request, ctx: IdParams) => {
  await requireAdmin();
  const g = await gameFromId((await ctx.params).id);
  await reorderQuestions(g.id, await parseJson(req, reorder));
  return json({ ok: true });
});
