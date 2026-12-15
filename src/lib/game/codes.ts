import { randomInt } from "node:crypto";

/** Game-code alphabet without look-alikes (no 0/O, 1/I). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export function generateGameCode(rand: (maxExclusive: number) => number = randomInt): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return out;
}

/**
 * Normalises a code typed or scanned by a player. Accepts any A-Z/0-9 code (the rehearsal game
 * `DEMO01` predates the alphabet rule), returns null when it can't be a code.
 */
export function normalizeGameCode(input: string | null | undefined): string | null {
  const code = String(input ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(code) ? code : null;
}
