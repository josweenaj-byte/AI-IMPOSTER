import { isUuid } from "@/lib/api/guards";
import { normalizeGameCode } from "@/lib/game/codes";
import { activeSlotImage } from "@/lib/game/engine";
import { handle, HttpError } from "@/lib/http";

/**
 * One slot's image of the RUNNING question, only while the phase is QUESTION or REVEAL. Anything
 * else is a 404, so earlier or upcoming images can't be fetched by guessing.
 */
export const GET = handle(
  async (_req: Request, ctx: { params: Promise<{ code: string; questionId: string; slot: string }> }) => {
    const { code: rawCode, questionId, slot } = await ctx.params;
    const code = normalizeGameCode(rawCode);
    const img = code && isUuid(questionId) && /^[A-D]$/.test(slot) ? await activeSlotImage(code, questionId, slot) : null;
    if (!img) throw new HttpError(404, "IMAGE_NOT_FOUND", "No such image.");
    return new Response(new Uint8Array(img.bytes), {
      headers: {
        "Content-Type": img.mime,
        "Cache-Control": "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  },
);
