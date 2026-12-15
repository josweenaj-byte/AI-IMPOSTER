import { isUuid } from "@/lib/api/guards";
import { requireAdmin } from "@/lib/auth/admin";
import { adminImage } from "@/lib/game/engine";
import { handle, HttpError } from "@/lib/http";

/** Admin-only thumbnails / previews of question images. */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ imageId: string }> }) => {
  await requireAdmin();
  const { imageId } = await ctx.params;
  const img = isUuid(imageId) ? await adminImage(imageId) : null;
  if (!img) throw new HttpError(404, "IMAGE_NOT_FOUND", "No such image.");
  return new Response(new Uint8Array(img.bytes), {
    headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
});
