import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { ImageRejectedError, MAX_UPLOAD_BYTES, processImage, processQuestionImages } from "@/lib/images/process";

describe("processImage", () => {
  it("re-encodes to WebP and strips EXIF, XMP and ICC metadata", async () => {
    const input = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#1a4ff1" } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "Made with an AI model", Software: "ImageGen 9" } } })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:c2pa="c2pa" c2pa:generator="ai"/></rdf:RDF></x:xmpmeta>')
      .toBuffer();
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined();
    expect(before.xmp).toBeDefined();

    const out = await processImage(input);
    expect(out.mime).toBe("image/webp");
    const after = await sharp(out.bytes).metadata();
    expect(after.format).toBe("webp");
    expect(after.exif).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.icc).toBeUndefined();
    expect(after.iptc).toBeUndefined();
    expect(out.bytes.includes(Buffer.from("ImageGen"))).toBe(false);
    expect(out.bytes.includes(Buffer.from("c2pa"))).toBe(false);
  });

  it("downsizes to at most 1600 px, never enlarges", async () => {
    const big = await sharp({ create: { width: 3200, height: 1000, channels: 3, background: "#fb87d0" } }).png().toBuffer();
    expect(await processImage(big)).toMatchObject({ width: 1600, height: 500 });
    const small = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#000" } }).png().toBuffer();
    expect(await processImage(small)).toMatchObject({ width: 300, height: 200 });
  });

  it("gives every image of a question the same pixel size, channels and encoding", async () => {
    const inputs = await Promise.all([
      sharp({ create: { width: 2400, height: 1350, channels: 3, background: "#1a4ff1" } }).jpeg({ quality: 95 }).toBuffer(),
      sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 251, g: 135, b: 208, alpha: 0.5 } } }).png().toBuffer(),
      sharp({ create: { width: 600, height: 900, channels: 3, background: "#ffffff" } }).webp({ quality: 40 }).toBuffer(),
      sharp({ create: { width: 320, height: 240, channels: 3, background: "#0a0a0a" } }).png().toBuffer(),
    ]);
    const out = await processQuestionImages(inputs);
    // Common box: the widest (1600 after fitting) by the tallest (1024) among the fitted images.
    expect(out.map((o) => [o.width, o.height])).toEqual(Array(4).fill([1600, 1024]));
    for (const o of out) {
      const meta = await sharp(o.bytes).metadata();
      expect(meta).toMatchObject({ format: "webp", width: 1600, height: 1024, channels: 3, hasAlpha: false });
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
    }
    // Letterboxed onto the ink canvas: the 1024x1024 image is pillarboxed.
    const { data } = await sharp(out[1].bytes).raw().toBuffer({ resolveWithObject: true });
    expect([data[0], data[1], data[2]].every((v) => v < 24)).toBe(true);
  });

  it("rejects non-images and files over 4 MB", async () => {
    await expect(processImage(Buffer.from("<html>not an image</html>"))).rejects.toMatchObject({ status: 400, code: "NOT_AN_IMAGE" });
    await expect(processImage(Buffer.alloc(0))).rejects.toBeInstanceOf(ImageRejectedError);
    await expect(processImage(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toMatchObject({ status: 413, code: "IMAGE_TOO_LARGE" });
  });
});
