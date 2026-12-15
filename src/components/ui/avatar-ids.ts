/**
 * The 12 avatar seeds players pick from (DiceBear `adventurer-neutral`). Stable forever: a player
 * row stores the id, so renaming one changes someone's face. Kept in a plain module (no
 * "use client") so server code and zod schemas can import it too.
 */
export const AVATAR_IDS = [
  "shell",
  "tide",
  "dune",
  "coral",
  "kelp",
  "reef",
  "gull",
  "surf",
  "lagoon",
  "pier",
  "drift",
  "palm",
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export function isAvatarId(id: unknown): id is AvatarId {
  return typeof id === "string" && (AVATAR_IDS as readonly string[]).includes(id);
}
