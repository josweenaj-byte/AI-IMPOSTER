/**
 * Upload processing: every image is re-encoded to WebP (≤1600 px) and loses ALL metadata (EXIF,
 * XMP, IPTC, ICC, C2PA/JUMBF), which could otherwise reveal which picture is AI-made.
 *
 * Not marked server-only so scripts/demo.ts can reuse it; sharp cannot be bundled for browsers anyway.
 */
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_EDGE = 1600;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "heif", "tiff", "svg"]);

export class ImageRejectedError extends Error {
  constructor(
    readonly status: 400 | 413,
    readonly code: "NOT_AN_IMAGE" | "IMAGE_TOO_LARGE",
    message: string,
  ) {
    super(message);
  }
}

export type ProcessedImage = { bytes: Buffer; width: number; height: number; mime: "image/webp" };

export async function processImage(input: Buffer | Uint8Array): Promise<ProcessedImage> {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImageRejectedError(413, "IMAGE_TOO_LARGE", "Images must be 4 MB or smaller.");
  }
  if (buf.byteLength === 0) throw new ImageRejectedError(400, "NOT_AN_IMAGE", "That file is not an image.");
  let format: string | undefined;
  try {
    format = (await sharp(buf, { failOn: "error" }).metadata()).format;
  } catch {
    throw new ImageRejectedError(400, "NOT_AN_IMAGE", "That file is not an image.");
  }
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw new ImageRejectedError(400, "NOT_AN_IMAGE", "That file is not a supported image.");
  }
  try {
    // rotate() bakes in the EXIF orientation before the metadata is dropped. sharp writes no
    // metadata unless asked (no withMetadata/keepExif/keepIccProfile), so the output is clean.
    const { data, info } = await sharp(buf, { failOn: "error", animated: false })
      .rotate()
      .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: data, width: info.width, height: info.height, mime: "image/webp" };
  } catch {
    throw new ImageRejectedError(400, "NOT_AN_IMAGE", "That image could not be read.");
  }
}
