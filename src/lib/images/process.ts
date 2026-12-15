/**
 * Upload processing: every image is re-encoded to WebP (≤1600 px) and loses ALL metadata (EXIF,
 * XMP, IPTC, ICC, C2PA/JUMBF), which could otherwise reveal which picture is AI-made. The images of
 * one question also share one pixel size and one encoder setting (processQuestionImages).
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

/** Letterbox colour: the brand ink, so bars read as part of the dark image frame. */
export const CANVAS_BACKGROUND = { r: 10, g: 10, b: 10 } as const;
/** One fixed encoder setting for every image, so quality/effort can't differ between AI and human. */
const WEBP_OPTIONS = { quality: 82, effort: 4, smartSubsample: false, alphaQuality: 100 } as const;

type Decoded = { data: Buffer; width: number; height: number };

/** Validates one upload and decodes it to raw sRGB pixels, oriented, flattened and ≤1600 px. */
async function decode(input: Buffer | Uint8Array): Promise<Decoded> {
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
    // rotate() bakes in the EXIF orientation before the metadata is dropped; flatten() removes any
    // alpha channel (whether a picture has one is itself a tell). Raw pixels carry no metadata.
    const { data, info } = await sharp(buf, { failOn: "error", animated: false })
      .rotate()
      .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .flatten({ background: CANVAS_BACKGROUND })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageRejectedError(400, "NOT_AN_IMAGE", "That image could not be read.");
  }
}

/**
 * Processes the images of ONE question together so they can't be told apart by anything but their
 * content:
 *   - every image is re-encoded to WebP with the same fixed settings and loses ALL metadata (EXIF,
 *     XMP, IPTC, ICC, C2PA/JUMBF);
 *   - every image comes out at the same pixel size: the question's common box (the largest width
 *     and the largest height among its images, each already ≤1600 px), with each picture scaled to
 *     fit ("contain") and centred on a #0a0a0a canvas.
 * Byte sizes still differ, because they depend on the content.
 */
export async function processQuestionImages(inputs: readonly (Buffer | Uint8Array)[]): Promise<ProcessedImage[]> {
  const decoded = await Promise.all(inputs.map((input) => decode(input)));
  if (decoded.length === 0) return [];
  const width = Math.max(...decoded.map((d) => d.width));
  const height = Math.max(...decoded.map((d) => d.height));
  return Promise.all(
    decoded.map(async (d) => {
      const { data, info } = await sharp(d.data, { raw: { width: d.width, height: d.height, channels: 3 } })
        .resize({ width, height, fit: "contain", background: CANVAS_BACKGROUND })
        .webp(WEBP_OPTIONS)
        .toBuffer({ resolveWithObject: true });
      return { bytes: data, width: info.width, height: info.height, mime: "image/webp" as const };
    }),
  );
}

/** One image on its own (its own size is the box). */
export async function processImage(input: Buffer | Uint8Array): Promise<ProcessedImage> {
  return (await processQuestionImages([input]))[0];
}
