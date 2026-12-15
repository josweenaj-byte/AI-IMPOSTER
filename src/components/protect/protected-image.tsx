"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageOff, RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * A quiz image drawn into a <canvas>, never an <img>.
 *
 * Why: an <img> gives every browser "Save image", drag-to-desktop and the iOS long-press sheet for
 * free. Here the bytes are fetched as a blob, decoded with createImageBitmap and painted, so there
 * is no image element and no URL in the DOM to copy. The canvas ignores pointer events and the
 * box turns off the touch callout, so a long press lands on a plain <div> with nothing to save.
 *
 * Honest limits: this is a deterrent. Anyone can still take an OS screenshot, photograph the
 * screen, or dig the response out of devtools. The faint tiled `watermark` (the player's name)
 * makes a leak traceable rather than impossible.
 *
 * Sizing: the component fills its box; give it one (e.g. `className="aspect-square w-full"`).
 * The canvas follows the box with a ResizeObserver at devicePixelRatio (capped at 2).
 *
 * `fetchInit` lets callers send headers (Authorization: Bearer …). It is read when `src`
 * changes, so passing a fresh object each render does not refetch.
 */
export type ProtectedImageProps = {
  src: string;
  alt: string;
  watermark?: string;
  fit?: "cover" | "contain";
  className?: string;
  onLoad?: (info: { width: number; height: number }) => void;
  onError?: (error: Error) => void;
  fetchInit?: RequestInit;
  /** Ground for the skeleton and the contain letterbox. */
  ground?: "light" | "dark";
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onLoad" | "onError" | "children">;

type Status = "loading" | "ready" | "error";

const DPR_CAP = 2;

export function ProtectedImage({
  src,
  alt,
  watermark,
  fit = "cover",
  className,
  onLoad,
  onError,
  fetchInit,
  ground = "light",
  ...rest
}: ProtectedImageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Status belongs to one (src, attempt) pair, so a new src reads as "loading" straight away
  // without a synchronous setState in the effect.
  const loadKey = `${attempt}:${src}`;
  const [result, setResult] = useState<{ key: string; status: Status }>({ key: "", status: "loading" });
  const status: Status = result.key === loadKey ? result.status : "loading";

  // Latest callbacks and init without making them effect dependencies.
  const latest = useRef({ onLoad, onError, fetchInit, watermark, fit });
  useEffect(() => {
    latest.current = { onLoad, onError, fetchInit, watermark, fit };
  });

  const draw = useCallback(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const bitmap = bitmapRef.current;
    if (!box || !canvas || !bitmap) return;
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (w === 0 || h === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const { fit: mode, watermark: mark } = latest.current;
    const scale =
      mode === "contain" ? Math.min(w / bitmap.width, h / bitmap.height) : Math.max(w / bitmap.width, h / bitmap.height);
    const dw = bitmap.width * scale;
    const dh = bitmap.height * scale;
    ctx.drawImage(bitmap, (w - dw) / 2, (h - dh) / 2, dw, dh);

    if (mark) drawWatermark(ctx, w, h, mark, getComputedStyle(box).fontFamily);
  }, []);

  // Fetch → blob → bitmap. Re-runs on a new src or a retry.
  useEffect(() => {
    const controller = new AbortController();
    const canvas = canvasRef.current;
    let bitmap: ImageBitmap | null = null;

    (async () => {
      try {
        const init = latest.current.fetchInit;
        const res = await fetch(src, { ...init, signal: controller.signal });
        if (!res.ok) throw new Error(`Image request failed (${res.status})`);
        const blob = await res.blob();
        if (typeof createImageBitmap !== "function") throw new Error("This browser can't decode images here");
        bitmap = await createImageBitmap(blob);
        if (controller.signal.aborted) {
          bitmap.close();
          return;
        }
        bitmapRef.current?.close();
        bitmapRef.current = bitmap;
        setResult({ key: loadKey, status: "ready" });
        draw();
        latest.current.onLoad?.({ width: bitmap.width, height: bitmap.height });
      } catch (err) {
        if (controller.signal.aborted) return;
        setResult({ key: loadKey, status: "error" });
        latest.current.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    })();

    return () => {
      controller.abort();
      if (bitmap && bitmapRef.current === bitmap) {
        bitmap.close();
        bitmapRef.current = null;
      }
      // Blank the canvas so the old picture never flashes under the next question.
      if (canvas) canvas.width = 0;
    };
  }, [src, loadKey, draw]);

  // Follow the box size (and redraw when the watermark or fit changes).
  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(box);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [watermark, fit, draw]);

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={alt}
      aria-busy={status === "loading" || undefined}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={cn(
        "relative isolate select-none overflow-hidden [-webkit-touch-callout:none] [-webkit-user-select:none]",
        ground === "dark" ? "bg-white/5" : "bg-paper-dim",
        className,
      )}
      {...rest}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        draggable={false}
        className={cn(
          "pointer-events-none absolute inset-0 block size-full",
          "transition-opacity duration-300 ease-out",
          status === "ready" ? "opacity-100" : "opacity-0",
        )}
      />
      {status === "loading" && <Skeleton ground={ground} className="absolute inset-0 rounded-none" />}
      {status === "error" && (
        <div
          className={cn(
            "absolute inset-0 grid place-items-center p-4 text-center",
            ground === "dark" ? "text-white/75" : "text-ink/65",
          )}
        >
          <div className="flex flex-col items-center gap-3">
            <ImageOff aria-hidden className="size-6" strokeWidth={1.8} />
            <p className="max-w-[22ch] text-[0.9375rem] font-light leading-snug">This picture didn&apos;t load.</p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAttempt((n) => n + 1);
              }}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.875rem] font-semibold",
                "transition-transform duration-150 ease-out active:scale-[0.97]",
                ground === "dark" ? "bg-white text-ink" : "bg-ink text-white",
              )}
            >
              <RotateCw aria-hidden className="size-4" strokeWidth={2.2} />
              Try again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A faint diagonal grid of the text, drawn into the canvas itself (so cropping the DOM can't
 * remove it). White with a thin dark edge reads faintly on both light and dark photos.
 */
function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, family: string) {
  const fontSize = Math.max(11, Math.min(18, Math.round(Math.min(w, h) / 18)));
  ctx.save();
  ctx.font = `500 ${fontSize}px ${family}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  const stepX = ctx.measureText(text).width + fontSize * 4;
  const stepY = fontSize * 5;
  const diag = Math.hypot(w, h);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  let row = 0;
  for (let y = -diag / 2; y <= diag / 2; y += stepY, row++) {
    const offset = row % 2 ? stepX / 2 : 0;
    for (let x = -diag / 2 - offset; x <= diag / 2; x += stepX) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(10, 10, 10, 0.08)";
      ctx.strokeText(text, x, y);
      ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
}
