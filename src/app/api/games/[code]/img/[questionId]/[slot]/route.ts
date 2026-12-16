import { isUuid } from "@/lib/api/guards";
import { normalizeGameCode } from "@/lib/game/codes";
import { activeSlotImage } from "@/lib/game/engine";
import { handle, HttpError } from "@/lib/http";
import { padWebp, paddedSizeFor } from "@/lib/images/pad";

/**
 * One slot's image of the RUNNING question, only while the phase is QUESTION or REVEAL. Anything
 * else is a 404, so earlier or upcoming images can't be fetched by guessing.
 *
 * Every picture of the question is padded to the same byte size before it is sent, so the network
 * panel can't tell the AI picture by its file size. The stored image is never changed.
 */
export const GET = handle(
  async (_req: Request, ctx: { params: Promise<{ code: string; questionId: string; slot: string }> }) => {
    const { code: rawCode, questionId, slot } = await ctx.params;
    const code = normalizeGameCode(rawCode);
    const img = code && isUuid(questionId) && /^[A-D]$/.test(slot) ? await activeSlotImage(code, questionId, slot) : null;
    if (!img) throw new HttpError(404, "IMAGE_NOT_FOUND", "No such image.");
    const body = img.mime === "image/webp" ? padWebp(img.bytes, paddedSizeFor(img.largest)) : img.bytes;
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": img.mime,
        "Cache-Control": "private, max-age=60, no-transform",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  },
);
