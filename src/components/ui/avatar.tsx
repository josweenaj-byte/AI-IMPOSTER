"use client";

import { useSyncExternalStore } from "react";
import { createAvatar } from "@dicebear/core";
import { adventurerNeutral } from "@dicebear/collection";
import { cn } from "@/lib/cn";
import { AVATAR_IDS } from "./avatar-ids";

export { AVATAR_IDS, isAvatarId, type AvatarId } from "./avatar-ids";

/**
 * A player's face: DiceBear `adventurer-neutral` drawn in the browser (never fetched from the
 * DiceBear API) on a brand ground. Grounds cycle blue, pink, ink-soft, paper-dim by the id's place
 * in AVATAR_IDS; unknown ids hash into the same four.
 *
 * Only the friendly half of the style is used (same picks as the S08 admin): no sneer, tongue or
 * scowl, since a seed is stable and nobody should be stuck with a glare beside their name.
 *
 * Rendered as a CSS background (not <img>): nothing to long-press-save, no SVG id clashes when 30
 * faces share a page. The server renders the coloured disc; the face fades in after hydration.
 */
const GROUNDS = ["#1a4ff1", "#fb87d0", "#4b5168", "#f5f6fa"] as const;

const v = (n: number) => `variant${String(n).padStart(2, "0")}`;
const MOUTHS = [1, 2, 3, 5, 6, 8, 9, 10, 21, 22, 23, 25, 27, 28, 30].map(v);
const EYEBROWS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(v);

function groundFor(id: string) {
  const i = (AVATAR_IDS as readonly string[]).indexOf(id);
  if (i !== -1) return GROUNDS[i % GROUNDS.length];
  let h = 0;
  for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) | 0;
  return GROUNDS[Math.abs(h) % GROUNDS.length];
}

const cache = new Map<string, string>();

/** The data URI for one id, drawn once per page load. */
function faceUri(id: string) {
  let uri = cache.get(id);
  if (!uri) {
    uri = createAvatar(adventurerNeutral, {
      seed: `aiimp:${id}`,
      backgroundColor: [groundFor(id).slice(1)],
      scale: 118,
      translateY: 4,
      mouth: MOUTHS as never,
      eyebrows: EYEBROWS as never,
    }).toDataUri();
    cache.set(id, uri);
  }
  return uri;
}

const noop = () => () => {};

export function Avatar({
  id,
  size = 48,
  ring,
  label,
  className,
}: {
  id: string;
  /** Diameter in px. */
  size?: number;
  /** A 2px ring with a white gap: true (ink), or a brand colour. */
  ring?: boolean | "blue" | "pink" | "ink" | "white";
  /** Accessible name (e.g. the player's name). Omit when the name is printed beside it. */
  label?: string;
  className?: string;
}) {
  // Client snapshot draws (and caches) the face; the server snapshot is null, so SSR sends only
  // the disc and hydration matches.
  const uri = useSyncExternalStore(noop, () => faceUri(id), () => null);
  const ringClass =
    ring === "blue"
      ? "ring-blue"
      : ring === "pink"
        ? "ring-pink"
        : ring === "white"
          ? "ring-white ring-offset-ink"
          : ring
            ? "ring-ink"
            : "";

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "relative inline-block shrink-0 overflow-hidden rounded-full",
        ring && "ring-2 ring-offset-2 ring-offset-white",
        ringClass,
        className,
      )}
      style={{ width: size, height: size, backgroundColor: groundFor(id) }}
    >
      <span
        className={cn(
          "absolute inset-0 bg-cover bg-center transition-opacity duration-200 ease-out",
          uri ? "opacity-100" : "opacity-0",
        )}
        style={uri ? { backgroundImage: `url("${uri}")` } : undefined}
      />
    </span>
  );
}
