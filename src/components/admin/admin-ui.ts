/**
 * The host console's shared styles, taken from the BeachHack admins the owner approved (hfc_reg:
 * components/admin/primitives.tsx + card.ts; site-v2: components/admin/ui.ts) so the quiz console
 * reads as one family with them: very round white cards lifted off a pale ground, tiny wide caps
 * for labels, heavy caps for headings, ink / pink / blue / white tiles, pills for what you press.
 * Adapted to this app's tokens: figures stay in the pixel face, headings in Geist.
 */

/** Tiny wide caps for labels, captions and quiet section titles. */
export const adminLabel = "text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.14em]";

/** A heading in the admins' poster style: heavy caps, tight lines. Size comes from the call site. */
export const adminPoster = "font-bold uppercase leading-[0.92] tracking-[-0.035em]";

/** The one card every panel sits in: white, very round, a faint edge and a soft lift. */
export const adminCard =
  "rounded-[28px] border border-ink/[0.05] bg-white shadow-[0_1px_2px_rgb(10_10_10/0.04),0_18px_40px_-28px_rgb(10_10_10/0.28)]";

/** A card that rises a little under a fine pointer. Only translate and the shadow move; reduced motion keeps it still. */
export const adminLift =
  "[@media(hover:hover)]:hover:shadow-[0_1px_2px_rgb(10_10_10/0.04),0_22px_44px_-24px_rgb(10_10_10/0.4)] motion-safe:transition-[translate,box-shadow] motion-safe:duration-200 motion-safe:ease-out motion-safe:[@media(hover:hover)]:hover:-translate-y-0.5";

/** Press feedback for pills and round buttons. */
export const adminPress = "transition-[transform,background-color,color,border-color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100";

/**
 * The stat tiles' grounds, as H4C's TILE_TONE in this app's colours. Each has an icon disc that
 * stands out from its ground; words are ink on pink and white, white on ink and blue.
 */
export const TILE_TONE = {
  ink: { box: "border-transparent bg-ink", disc: "bg-pink text-ink", label: "text-white/75", value: "text-white" },
  pink: { box: "border-transparent bg-pink", disc: "bg-ink text-pink", label: "text-ink/75", value: "text-ink" },
  blue: { box: "border-transparent bg-blue", disc: "bg-white text-blue", label: "text-white/85", value: "text-white" },
  white: { box: "border-ink/[0.05] bg-white", disc: "bg-ink text-white", label: "text-ink/60", value: "text-ink" },
} as const;
export type TileTone = keyof typeof TILE_TONE;
