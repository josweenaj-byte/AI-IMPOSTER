/**
 * Browser-side image prep for the question uploader. Vercel rejects a request body over 4.5 MB
 * (with a plain-text 413) and a round-3 question carries four images, so every file is decoded,
 * scaled to ≤1600 px on its longest side and re-encoded as WebP (~0.85) before upload, and the
 * whole question is kept within MAX_UPLOAD_BYTES. Re-encoding also drops the original file's
 * metadata early (the server strips it again with sharp).
 *
 * Falls back to JPEG where the browser can't encode WebP (older Safari). A heavy picture steps
 * down a ladder (quality first, then size) until it fits its share of the budget.
 */
export const MAX_EDGE = 1600;
/** Every image of one question together, leaving room under Vercel's 4.5 MB for the form fields. */
export const MAX_UPLOAD_BYTES = 4_000_000;
/** MAX_UPLOAD_BYTES as people read it. */
export const MAX_UPLOAD_LABEL = "4 MB";
/** No single picture needs more than this, even alone in a round-1 question. */
export const TARGET_BYTES = 1_500_000;
export const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif";

/** Longest edge and quality, tried in order until a picture fits. */
const LADDER: { edge: number; quality: number }[] = [
  { edge: 1600, quality: 0.85 },
  { edge: 1600, quality: 0.72 },
  { edge: 1440, quality: 0.66 },
  { edge: 1280, quality: 0.62 },
  { edge: 1100, quality: 0.6 },
  { edge: 960, quality: 0.58 },
  { edge: 800, quality: 0.55 },
  { edge: 640, quality: 0.5 },
];

export type Prepared = { blob: Blob; width: number; height: number; originalBytes: number; file: File; step: number };

export class PrepareError extends Error {}

/** Per-image byte target so `count` images fit one upload together. */
export function perImageTarget(count: number): number {
  return Math.min(TARGET_BYTES, Math.floor(MAX_UPLOAD_BYTES / Math.max(1, count)));
}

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

/**
 * Resize and re-encode one picture to at most `targetBytes`, starting at ladder step `fromStep`
 * (a later call can continue where an earlier one stopped). Throws PrepareError if even the
 * smallest step is too heavy.
 */
export async function prepareImage(file: File, targetBytes = TARGET_BYTES, fromStep = 0): Promise<Prepared> {
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|avif|heic|heif)$/i.test(file.name)) {
    throw new PrepareError("Pick an image file (PNG, JPG, WebP…).");
  }
  const img = await decode(file);
  try {
    if (!img.width || !img.height) throw new PrepareError("That image is empty.");
    for (let step = Math.min(fromStep, LADDER.length - 1); step < LADDER.length; step++) {
      const { edge, quality } = LADDER[step];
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
      if (blob.size <= targetBytes) return { blob, width: w, height: h, originalBytes: file.size, file, step };
    }
    throw new PrepareError("That image is too detailed to upload, even resized. Try a smaller one.");
  } finally {
    img.close();
  }
}

/**
 * Make one question's images fit MAX_UPLOAD_BYTES together. Already fitting: returned as is.
 * Otherwise every image over its fair share (budget / count) is re-encoded further down the
 * ladder until it fits that share, so the total fits too. Throws PrepareError when it can't.
 */
export async function fitToUpload(images: Prepared[], budget = MAX_UPLOAD_BYTES): Promise<Prepared[]> {
  const total = (list: Prepared[]) => list.reduce((n, p) => n + p.blob.size, 0);
  if (total(images) <= budget) return images;
  const share = Math.floor(budget / images.length);
  let out: Prepared[];
  try {
    out = await Promise.all(images.map((p) => (p.blob.size > share ? prepareImage(p.file, share, p.step + 1) : p)));
  } catch (err) {
    if (err instanceof PrepareError) out = images;
    else throw err;
  }
  if (total(out) > budget) {
    throw new PrepareError(`These images are too large to upload together (over ${budget === MAX_UPLOAD_BYTES ? MAX_UPLOAD_LABEL : formatBytes(budget)}). Try smaller pictures.`);
  }
  return out;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
