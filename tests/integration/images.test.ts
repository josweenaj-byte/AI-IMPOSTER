import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { ImageRejectedError, MAX_UPLOAD_BYTES, processImage } from "@/lib/images/process";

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

  it("rejects non-images and files over 4 MB", async () => {
    await expect(processImage(Buffer.from("<html>not an image</html>"))).rejects.toMatchObject({ status: 400, code: "NOT_AN_IMAGE" });
    await expect(processImage(Buffer.alloc(0))).rejects.toBeInstanceOf(ImageRejectedError);
    await expect(processImage(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toMatchObject({ status: 413, code: "IMAGE_TOO_LARGE" });
  });
});
