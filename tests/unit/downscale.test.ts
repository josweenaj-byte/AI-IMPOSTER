import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitToUpload, MAX_UPLOAD_BYTES, perImageTarget, prepareImage, PrepareError } from "@/components/admin/downscale";

/**
 * jsdom has no canvas encoder: fake one whose output size follows pixels × quality, so the ladder
 * (quality first, then size) behaves like a real heavy photo.
 */
let bytesPerPixel = 0.5;
beforeEach(() => {
  bytesPerPixel = 0.5;
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 2400, height: 2400, close: vi.fn() })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => ({ drawImage: vi.fn(), imageSmoothingEnabled: true, imageSmoothingQuality: "high" }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb, type, quality) {
    const size = Math.round(this.width * this.height * bytesPerPixel * (quality ?? 0.9));
    cb(new Blob([new Uint8Array(size)], { type: type ?? "image/png" }));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (name: string) => new File([new Uint8Array(10)], name, { type: "image/png" });

describe("upload budget", () => {
  it("gives each image its share of 4 MB", () => {
    expect(perImageTarget(1)).toBe(1_500_000);
    expect(perImageTarget(4)).toBe(1_000_000);
  });

  it("prepares a heavy image down to its target", async () => {
    const p = await prepareImage(file("a.png"), 1_000_000);
    expect(p.blob.size).toBeLessThanOrEqual(1_000_000);
    expect(p.step).toBeGreaterThan(0);
  });

  it("shrinks a question that grew past 4 MB (round 1 image kept in a round 3 question)", async () => {
    bytesPerPixel = 0.66;
    const big = await prepareImage(file("r1.png"), perImageTarget(1));
    const rest = await Promise.all(["b", "c", "d"].map((n) => prepareImage(file(`${n}.png`), perImageTarget(4))));
    const before = [big, ...rest];
    expect(before.reduce((n, p) => n + p.blob.size, 0)).toBeGreaterThan(MAX_UPLOAD_BYTES);
    const after = await fitToUpload(before);
    expect(after.reduce((n, p) => n + p.blob.size, 0)).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    expect(after[0]).not.toBe(big);
  });

  it("leaves a question that already fits alone", async () => {
    const imgs = await Promise.all(["a", "b"].map((n) => prepareImage(file(`${n}.png`), perImageTarget(2))));
    expect(await fitToUpload(imgs)).toBe(imgs);
  });

  it("explains when even the smallest size can't fit", async () => {
    const imgs = await Promise.all(["a", "b"].map((n) => prepareImage(file(`${n}.png`), perImageTarget(2))));
    bytesPerPixel = 50;
    await expect(fitToUpload(imgs, 1_000_000)).rejects.toBeInstanceOf(PrepareError);
  });
});
