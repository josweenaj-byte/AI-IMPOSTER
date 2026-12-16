// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { processQuestionImages } from "@/lib/images/process";
import { minPaddedSize, padWebp, paddedSizeFor } from "@/lib/images/pad";

/** A noisy picture (compresses badly) and a flat one (compresses well): very different file sizes. */
async function noisy(w: number, h: number) {
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < px.length; i++) px[i] = (i * 2654435761) >>> 24;
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}
async function flat(w: number, h: number) {
  return sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 120, b: 40 } } }).png().toBuffer();
}

/** Chunk ids of a RIFF/WebP file, in order. */
function chunks(b: Buffer) {
  const ids: string[] = [];
  for (let i = 12; i + 8 <= b.length; ) {
    const size = b.readUInt32LE(i + 4);
    ids.push(b.toString("latin1", i, i + 4));
    i += 8 + size + (size & 1);
  }
  return ids;
}

describe("padWebp", () => {
  it("gives every picture of a question the same byte size without changing a pixel", async () => {
    const processed = await processQuestionImages([await noisy(320, 240), await flat(300, 200), await flat(120, 300)]);
    const sizes = processed.map((p) => p.bytes.length);
    expect(new Set(sizes).size).toBeGreaterThan(1);

    const target = paddedSizeFor(Math.max(...sizes));
    const padded = processed.map((p) => padWebp(p.bytes, target));
    expect(new Set(padded.map((p) => p.length)).size).toBe(1);
    expect(padded[0].length).toBeGreaterThanOrEqual(minPaddedSize(Math.max(...sizes)));
    expect(padded[0].readUInt32LE(4)).toBe(padded[0].length - 8); // RIFF size is right

    for (const [i, p] of padded.entries()) {
      // Only the image and the filler: no EXIF, XMP, ICC or anything else.
      expect(chunks(p)).toEqual(["VP8X", expect.stringMatching(/^VP8[ L]$/), "FILL"]);
      expect(p[20] & 0b0011_1110).toBe(0); // VP8X flags: no ICC, alpha, EXIF, XMP or animation
      const before = await sharp(processed[i].bytes).raw().toBuffer({ resolveWithObject: true });
      const after = await sharp(p).raw().toBuffer({ resolveWithObject: true });
      expect(after.info.width).toBe(processed[i].width);
      expect(after.info.height).toBe(processed[i].height);
      expect(after.data.equals(before.data)).toBe(true);
    }
  });

  it("leaves anything it doesn't understand alone", async () => {
    const png = await flat(10, 10);
    expect(padWebp(png, 4096)).toBe(png);
    const webp = await sharp(png).webp().toBuffer();
    const withTrailing = Buffer.concat([webp, Buffer.from("junk")]);
    expect(padWebp(withTrailing, 4096)).toBe(withTrailing);
  });

  it("pads to 64 KiB steps above the largest file", () => {
    expect(paddedSizeFor(10)).toBe(64 * 1024);
    expect(paddedSizeFor(64 * 1024)).toBe(128 * 1024);
  });
});
