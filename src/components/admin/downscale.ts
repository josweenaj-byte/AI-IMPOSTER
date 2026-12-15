/**
 * Browser-side image prep for the question uploader. Vercel caps a request body at 4.5 MB and a
 * round-3 question carries four images, so every file is decoded, scaled to ≤1600 px on its
 * longest side and re-encoded as WebP (~0.85) before upload. Re-encoding also drops the original
 * file's metadata early (the server strips it again with sharp).
 *
 * Falls back to JPEG where the browser can't encode WebP (older Safari), and steps quality down if
 * a picture is still heavy, so four images always fit in one request.
 */
export const MAX_EDGE = 1600;
/** Per image after encoding: four of these stay well under 4.5 MB with the form overhead. */
export const TARGET_BYTES = 1_000_000;
export const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif";

export type Prepared = { blob: Blob; width: number; height: number; originalBytes: number };

export class PrepareError extends Error {}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall through to <img> (e.g. formats createImageBitmap rejects but <img> can show)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PrepareError("That file isn't an image this browser can read.");
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function prepareImage(file: File): Promise<Prepared> {
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|avif|heic|heif)$/i.test(file.name)) {
    throw new PrepareError("Pick an image file (PNG, JPG, WebP…).");
  }
  const img = await decode(file);
  try {
    if (!img.width || !img.height) throw new PrepareError("That image is empty.");
    let edge = MAX_EDGE;
    let quality = 0.85;
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = Math.min(1, edge / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PrepareError("This browser can't resize images.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img.source, 0, 0, w, h);
      let blob = await encode(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") blob = await encode(canvas, "image/jpeg", Math.min(0.9, quality + 0.03));
      if (!blob) throw new PrepareError("Couldn't encode that image.");
      if (blob.size <= TARGET_BYTES || attempt === 3) {
        if (blob.size > 3_500_000) throw new PrepareError("That image is still too large after resizing.");
        return { blob, width: w, height: h, originalBytes: file.size };
      }
      // Too heavy (very noisy photo): lower quality first, then size.
      if (quality > 0.72) quality = 0.72;
      else edge = Math.round(edge * 0.8);
    }
    throw new PrepareError("Couldn't shrink that image.");
  } finally {
    img.close();
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
