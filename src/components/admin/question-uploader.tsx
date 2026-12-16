"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Check, CircleAlert, ImagePlus, Info, LoaderCircle, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ApiError, createQuestion } from "@/lib/client/api";
import { imageCountFor, questionTypeFor, ROUNDS, type Round } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { Segmented, SectionHead } from "./controls";
import { ACCEPT, fitToUpload, formatBytes, MAX_UPLOAD_LABEL, perImageTarget, prepareImage, PrepareError, type Prepared } from "./downscale";
import { DEFAULT_PROMPTS, ROUND_META } from "./format";
import { errorMessage } from "./use-action";

type SlotState =
  | { key: number; name: string; status: "preparing" }
  | { key: number; name: string; status: "ready"; prepared: Prepared; url: string }
  | { key: number; name: string; status: "error"; error: string };

let slotKey = 0;

/**
 * Add one question: pick the round, the prompt (the type's default until you edit it), an
 * optional explanation for the reveal, the images (1 for rounds 1 and 4, 2 for round 2, 4 for
 * round 3: drop them anywhere on the card, on a slot, or pick), and mark each picture AI or real
 * (on multi-picture rounds any number can be AI, none included).
 * Every image is resized in the browser first (≤1600 px, WebP) with its own progress and errors,
 * and the question as a whole is kept under MAX_UPLOAD_BYTES (Vercel refuses bodies over 4.5 MB):
 * each image aims for its share, and on submit anything still over is shrunk further.
 */
export function QuestionUploader({
  gameId,
  round,
  onRoundChange,
  onCreated,
}: {
  gameId: string;
  round: Round;
  onRoundChange: (r: Round) => void;
  onCreated: (round: Round) => Promise<void> | void;
}) {
  const type = questionTypeFor(round);
  const count = imageCountFor(round);
  const [prompt, setPrompt] = useState(DEFAULT_PROMPTS[type]);
  const [promptTouched, setPromptTouched] = useState(false);
  const [explanation, setExplanation] = useState("");
  const [slots, setSlots] = useState<(SlotState | null)[]>(() => Array(count).fill(null));
  /** Multi-picture rounds: indexes of the images marked AI. Empty is allowed (no AI picture). */
  const [aiSet, setAiSet] = useState<number[]>([]);
  const [answer, setAnswer] = useState<"AI" | "HUMAN" | null>(null);
  const [uploading, setUploading] = useState<false | "fitting" | "sending">(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pickAllRef = useRef<HTMLInputElement>(null);
  const promptId = useId();
  const explId = useId();

  // Round (and so type/count) changed: resize the slot list, keep the default prompt in step.
  const [shapeFor, setShapeFor] = useState(round);
  if (shapeFor !== round) {
    setShapeFor(round);
    const next = slots.slice(0, count);
    while (next.length < count) next.push(null);
    setSlots(next);
    setAiSet((cur) => cur.filter((i) => i < count));
    if (!promptTouched) setPrompt(DEFAULT_PROMPTS[type]);
    setFormError(null);
  }

  // Preview URLs: revoke every one that left the slot list (replaced, removed, round changed,
  // submitted), and the rest on unmount.
  const slotsRef = useRef(slots);
  const urlsRef = useRef(new Set<string>());
  useEffect(() => {
    slotsRef.current = slots;
    const live = new Set(slots.flatMap((s) => (s?.status === "ready" ? [s.url] : [])));
    for (const u of urlsRef.current) if (!live.has(u)) URL.revokeObjectURL(u);
    urlsRef.current = live;
  }, [slots]);
  useEffect(
    () => () => {
      for (const u of urlsRef.current) URL.revokeObjectURL(u);
    },
    [],
  );

  const place = (files: File[], startAt?: number) => {
    const imgs = files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|heic|heif)$/i.test(f.name));
    if (imgs.length === 0) {
      if (files.length) toast.error("Those files aren't images.");
      return;
    }
    setFormError(null);
    const current = slotsRef.current;
    // Targets: the given slot onwards, else empty slots first, then from the top.
    const order =
      startAt !== undefined
        ? [...Array(count).keys()].map((i) => (startAt + i) % count)
        : [...current.keys()].filter((i) => !current[i]).concat([...current.keys()].filter((i) => current[i]));
    const jobs = imgs.slice(0, count).map((file, k) => ({ i: order[k], file, key: ++slotKey }));
    setSlots((prev) => {
      const next = [...prev];
      for (const { i, file, key } of jobs) next[i] = { key, name: file.name, status: "preparing" };
      return next;
    });
    for (const { i, file, key } of jobs) {
      prepareImage(file, perImageTarget(count)).then(
        (prepared) => {
          // Dropped or replaced meanwhile? Then this result is stale.
          if (slotsRef.current[i]?.key !== key) return;
          const url = URL.createObjectURL(prepared.blob);
          setSlots((cur) => {
            const out = [...cur];
            out[i] = { key, name: file.name, status: "ready", prepared, url };
            return out;
          });
        },
        (err: unknown) =>
          setSlots((cur) => {
            if (cur[i]?.key !== key) return cur;
            const out = [...cur];
            out[i] = { key, name: file.name, status: "error", error: errorMessage(err) };
            return out;
          }),
      );
    }
    if (imgs.length > count) toast.message(`Round ${round} takes ${count === 1 ? "one image" : `${count} images`}; the extra ones were left out.`);
  };

  const clearSlot = (i: number) => {
    setSlots((prev) => {
      const out = [...prev];
      out[i] = null;
      return out;
    });
    setAiSet((cur) => cur.filter((j) => j !== i));
  };

  const toggleAi = (i: number) =>
    setAiSet((cur) => (cur.includes(i) ? cur.filter((j) => j !== i) : [...cur, i].sort((a, b) => a - b)));

  const ready = slots.filter((s) => s?.status === "ready").length;
  const preparing = slots.some((s) => s?.status === "preparing");
  const missing: string[] = [];
  if (ready < count) missing.push(count === 1 ? "Add the image" : `Add ${count - ready} more image${count - ready === 1 ? "" : "s"}`);
  if (type === "binary" && !answer) missing.push("say if it's AI or human");
  const canSubmit = missing.length === 0 && !preparing && !uploading;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setUploading("fitting");
    setFormError(null);
    try {
      const ready = slots as Extract<SlotState, { status: "ready" }>[];
      // Round changes can leave images sized for a one-image round in a four-image one: shrink
      // whatever is over its share so the whole request stays under the limit.
      const fitted = await fitToUpload(ready.map((s) => s.prepared));
      if (fitted.some((p, i) => p !== ready[i].prepared)) {
        setSlots(ready.map((s, i) => (fitted[i] === s.prepared ? s : { ...s, prepared: fitted[i], url: URL.createObjectURL(fitted[i].blob) })));
      }
      const images = fitted.map((p) => p.blob);
      setUploading("sending");
      await createQuestion(gameId, {
        round,
        prompt: prompt.trim() || undefined,
        explanation: explanation.trim() || undefined,
        ...(type === "binary" ? { correctAnswer: answer! } : { aiIndexes: aiSet.filter((i) => i < count) }),
        images,
      });
      toast.success(`Question added to round ${round}`);
      setSlots(Array(count).fill(null));
      setAiSet([]);
      setAnswer(null);
      setExplanation("");
      await onCreated(round);
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 413
          ? `That upload was too large. Keep the images under ${MAX_UPLOAD_LABEL} in all.`
          : errorMessage(err);
      setFormError(message);
      // A size problem is explained inline next to the images; anything else also toasts.
      if (!(err instanceof PrepareError)) toast.error("The question wasn't added", { description: message });
    } finally {
      setUploading(false);
    }
  };

  const totalBytes = slots.reduce((n, s) => n + (s?.status === "ready" ? s.prepared.blob.size : 0), 0);

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="uploader-title"
      onDragEnter={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) setDragging(true);
      }}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        place([...e.dataTransfer.files]);
      }}
      className={cn(
        adminCard,
        "flex flex-col gap-5 p-6 transition-[box-shadow] duration-150 sm:p-7",
        dragging && "ring-2 ring-blue",
      )}
    >
      <SectionHead title={<span id="uploader-title">Add a question</span>} />

      <div className="flex flex-col gap-2">
        <span className="text-[0.9375rem] font-medium">Round</span>
        <Segmented
          label="Round"
          value={round}
          onChange={onRoundChange}
          className="w-full [&>button]:flex-1"
          options={ROUNDS.map((r) => ({
            value: r,
            label: (
              <>
                R{r}
                <span className="sr-only">, {ROUND_META[r].name}</span>
              </>
            ),
          }))}
        />
        <p className="text-[0.8125rem] font-light text-ink/60">
          {ROUND_META[round].detail}.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={promptId} className="text-[0.9375rem] font-medium">
          Prompt
        </label>
        <input
          id={promptId}
          value={prompt}
          maxLength={300}
          onChange={(e) => {
            setPrompt(e.target.value);
            setPromptTouched(true);
          }}
          className="h-12 w-full rounded-[1rem] bg-white px-4 text-[1rem] text-ink ring-1 ring-inset ring-line outline-none transition-shadow focus:ring-2 focus:ring-blue"
        />
        {promptTouched && prompt !== DEFAULT_PROMPTS[type] && (
          <button
            type="button"
            className="self-start text-[0.8125rem] font-medium text-blue underline-offset-4 hover:underline"
            onClick={() => {
              setPrompt(DEFAULT_PROMPTS[type]);
              setPromptTouched(false);
            }}
          >
            Use the default prompt
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[0.9375rem] font-medium">
            {count === 1 ? "Image" : `Images`}{" "}
            <span className="font-light text-ink/60">
              {ready}/{count}
            </span>
          </span>
          <button
            type="button"
            onClick={() => pickAllRef.current?.click()}
            className="text-[0.8125rem] font-semibold text-blue underline-offset-4 hover:underline"
          >
            {count === 1 ? "Choose file" : "Choose files"}
          </button>
          <input
            ref={pickAllRef}
            type="file"
            accept={ACCEPT}
            multiple={count > 1}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              place([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </div>
        <div className={cn("grid gap-2", count === 1 ? "grid-cols-1" : "grid-cols-2")} role={type === "pick_ai" ? "group" : undefined} aria-label={type === "pick_ai" ? "Mark each image AI or real" : undefined}>
          {slots.map((s, i) => (
            <SlotTile
              key={i}
              index={i}
              slot={s}
              single={count === 1}
              pickAi={type === "pick_ai"}
              isAi={aiSet.includes(i)}
              uploading={uploading !== false}
              onFiles={(files) => place(files, i)}
              onClear={() => clearSlot(i)}
              onToggleAi={() => toggleAi(i)}
            />
          ))}
        </div>
        {type === "pick_ai" && (
          <p className="text-[0.8125rem] font-light text-ink/60">
            Tap the tag on each picture to mark it AI or real. Any number can be AI.
          </p>
        )}
        {type === "pick_ai" && ready > 0 && aiSet.length === 0 && (
          <p className="flex items-start gap-2 rounded-tile bg-blue-50 px-3 py-2 text-[0.8125rem] leading-snug text-ink">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-blue" strokeWidth={2.2} />
            No picture marked AI: players score by leaving all unmarked. Use this sparingly.
          </p>
        )}
        <p className="text-[0.75rem] font-light text-ink/60">
          Drop images anywhere on this card. They&apos;re resized to 1600 px WebP before upload{totalBytes ? ` (${formatBytes(totalBytes)} in all)` : ""}.
        </p>
      </div>

      {type === "binary" && (
        <div className="flex flex-col gap-2">
          <span className="text-[0.9375rem] font-medium">This image is</span>
          <Segmented
            label="This image is"
            value={answer ?? ("" as "AI")}
            onChange={setAnswer}
            className="w-full [&>button]:flex-1"
            options={[
              { value: "AI", label: "AI-made" },
              { value: "HUMAN", label: "Made by a human" },
            ]}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={explId} className="text-[0.9375rem] font-medium">
          Explanation <span className="font-light text-ink/60">(optional, shown at the reveal)</span>
        </label>
        <textarea
          id={explId}
          value={explanation}
          maxLength={1000}
          rows={2}
          placeholder="Look at the hands: six fingers on the left."
          onChange={(e) => setExplanation(e.target.value)}
          className="min-h-20 w-full resize-y rounded-[1rem] bg-white px-4 py-3 text-[0.9375rem] leading-snug text-ink ring-1 ring-inset ring-line outline-none transition-shadow placeholder:text-ink/35 focus:ring-2 focus:ring-blue"
        />
      </div>

      {formError && (
        <p role="alert" className="flex items-start gap-2.5 rounded-tile bg-pink-50 px-4 py-3 text-[0.875rem] leading-snug text-ink">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-pink-deep" strokeWidth={2.4} />
          {formError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" block loading={uploading !== false} disabled={!canSubmit}>
          {uploading ? "Uploading" : `Add to round ${round}`}
        </Button>
        <p aria-live="polite" className="min-h-5 text-center text-[0.8125rem] font-light text-ink/60">
          {uploading === "fitting"
            ? "Shrinking the images to fit one upload…"
            : uploading
              ? "Sending the images…"
              : preparing
                ? "Resizing images…"
                : missing.length
                  ? `${missing[0][0].toUpperCase()}${missing.join(" and ").slice(1)}.`
                  : "Ready to add."}
        </p>
      </div>
    </form>
  );
}

function SlotTile({
  index,
  slot,
  single,
  pickAi,
  isAi,
  uploading,
  onFiles,
  onClear,
  onToggleAi,
}: {
  index: number;
  slot: SlotState | null;
  single: boolean;
  pickAi: boolean;
  isAi: boolean;
  uploading: boolean;
  onFiles: (files: File[]) => void;
  onClear: () => void;
  onToggleAi: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const letter = String.fromCharCode(65 + index);

  return (
    <div
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        "relative overflow-hidden rounded-tile bg-white ring-1 ring-inset transition-[box-shadow] duration-150",
        single ? "aspect-[16/10]" : "aspect-square",
        isAi ? "ring-[3px] ring-pink" : over ? "ring-2 ring-blue" : "ring-line",
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {!slot ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex size-full flex-col items-center justify-center gap-2 text-ink/60 transition-colors hover:bg-blue-50/50 hover:text-blue"
        >
          <ImagePlus aria-hidden className="size-6" strokeWidth={1.8} />
          <span className="text-[0.8125rem] font-medium">{single ? "Drop or choose an image" : `Image ${letter}`}</span>
        </button>
      ) : slot.status === "preparing" ? (
        <div className="flex size-full flex-col items-center justify-center gap-2 px-3 text-center text-ink/60">
          <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
          <span className="text-[0.75rem] font-medium">Resizing…</span>
          <span className="w-full truncate text-[0.6875rem] font-light">{slot.name}</span>
        </div>
      ) : slot.status === "error" ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex size-full flex-col items-center justify-center gap-1.5 bg-pink-50 px-3 text-center"
        >
          <CircleAlert aria-hidden className="size-5 text-pink-deep" />
          <span className="text-[0.75rem] font-medium text-pink-deep">{slot.error}</span>
          <span className="text-[0.6875rem] font-light text-ink/60">Choose another</span>
        </button>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the resized blob */}
          <img src={slot.url} alt={`Image ${letter}: ${slot.name}`} className="size-full object-cover" />
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-ink/70 px-2 py-1 text-[0.6875rem] text-white">
            <span className="truncate">
              {single ? "" : `${letter} · `}
              {slot.prepared.width}×{slot.prepared.height} · {formatBytes(slot.prepared.blob.size)}
            </span>
            {uploading ? (
              <LoaderCircle aria-label="Uploading" className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
            ) : (
              <Check aria-label="Ready" className="size-3.5 shrink-0" strokeWidth={3} />
            )}
          </span>
          {!uploading && (
            <button
              type="button"
              onClick={onClear}
              aria-label={`Remove image ${letter}`}
              className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-white/90 text-ink transition-transform duration-150 ease-out active:scale-[0.92]"
            >
              <X aria-hidden className="size-4" strokeWidth={2.4} />
            </button>
          )}
          {pickAi && (
            <button
              type="button"
              aria-pressed={isAi}
              aria-label={`Image ${letter} is AI`}
              title={isAi ? `Image ${letter} is marked AI. Tap to mark it real.` : `Image ${letter} is marked real. Tap to mark it AI.`}
              onClick={onToggleAi}
              disabled={uploading}
              className={cn(
                "absolute left-1.5 top-1.5 inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[0.6875rem] font-semibold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100",
                isAi ? "bg-pink text-ink" : "bg-white/90 text-ink/70 ring-1 ring-inset ring-ink/10 hover:text-ink",
              )}
            >
              {isAi ? (
                <Sparkles aria-hidden className="size-3.5" strokeWidth={2.2} />
              ) : (
                <Camera aria-hidden className="size-3.5" strokeWidth={2.2} />
              )}
              {isAi ? "AI" : "Real"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
