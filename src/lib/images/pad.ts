/**
 * Pads a WebP file to an exact byte size, so the pictures of one question all download at the same
 * size and a player with devtools open can't compare them (an AI picture's file size is a tell:
 * smoother pixels compress differently).
 *
 * How: the file is rewritten in WebP's extended form (a VP8X header ahead of the untouched image
 * chunk) and an extra chunk of zeros is added after the image. The WebP container spec lets
 * extended files carry chunks a decoder doesn't know, and decoders skip them, so the picture
 * decodes exactly as before in every browser. The filler is random bytes: nothing in it depends on
 * the picture, and it can't be compressed in transit, so the transferred sizes match too.
 *
 * Input must be a single-image WebP (what processQuestionImages writes: one VP8 or VP8L chunk, no
 * metadata). Anything else is returned unchanged rather than risk a broken image.
 */

import { randomBytes } from "node:crypto";

const FILLER_ID = "FILL";

function u32(n: number) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}

function u24(n: number) {
  const b = Buffer.alloc(3);
  b.writeUIntLE(n, 0, 3);
  return b;
}

/** Width and height from the image chunk (VP8 lossy or VP8L lossless). */
function dimensions(id: string, data: Buffer): { width: number; height: number } | null {
  if (id === "VP8 ") {
    // 3-byte frame tag, start code 9d 01 2a, then 14-bit width and height.
    if (data.length < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null;
    return { width: data.readUInt16LE(6) & 0x3fff, height: data.readUInt16LE(8) & 0x3fff };
  }
  if (id === "VP8L") {
    if (data.length < 5 || data[0] !== 0x2f) return null;
    const bits = data.readUInt32LE(1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** The smallest size a padded copy of `bytes` can have (VP8X header + filler chunk header). */
export function minPaddedSize(byteLength: number) {
  return byteLength + 18 + 8;
}

/** `bytes` padded to exactly `target` bytes (rounded up to even), or unchanged if it can't be. */
export function padWebp(bytes: Buffer, target: number): Buffer {
  if (bytes.length < 20 || bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WEBP") return bytes;
  const id = bytes.toString("latin1", 12, 16);
  const size = bytes.readUInt32LE(16);
  const chunkEnd = 20 + size + (size & 1);
  // Exactly one image chunk and nothing after it.
  if (chunkEnd !== bytes.length) return bytes;
  const dims = dimensions(id, bytes.subarray(20, 20 + size));
  if (!dims) return bytes;

  const imageChunk = bytes.subarray(12, chunkEnd);
  const vp8x = Buffer.concat([
    Buffer.from("VP8X", "latin1"),
    u32(10),
    Buffer.alloc(4), // flags all off: no alpha, ICC, EXIF, XMP or animation
    u24(dims.width - 1),
    u24(dims.height - 1),
  ]);
  const head = 12 + vp8x.length + imageChunk.length;
  const want = Math.max(target + (target & 1), head + 8);
  const fillerSize = want - head - 8;
  const filler = Buffer.concat([Buffer.from(FILLER_ID, "latin1"), u32(fillerSize), randomBytes(fillerSize)]);
  const body = Buffer.concat([Buffer.from("WEBP", "latin1"), vp8x, imageChunk, filler]);
  return Buffer.concat([Buffer.from("RIFF", "latin1"), u32(body.length), body]);
}

/** The size every picture of a question is padded to: the largest one, plus headroom, in 64 KiB steps. */
export function paddedSizeFor(largest: number) {
  const step = 64 * 1024;
  return Math.ceil((minPaddedSize(largest) + 1) / step) * step;
}
