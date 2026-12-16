/**
 * Rehearsal game `DEMO01` with generated artwork for all four rounds:
 *   R1: 4 binary · R2: 2 pick-of-2 · R3: 2 pick-of-4 · R4: 3 binary.
 * Idempotent: re-running resets DEMO01 to a clean lobby (players, answers and questions replaced).
 * Images are distinct SVG compositions rendered with sharp and re-encoded by processQuestionImages (WebP,
 * metadata stripped) — the same path real uploads take.
 *
 * Kept free of `server-only` imports so `tsx scripts/seed.ts` can load it.
 */
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import sharp from "sharp";

import * as schema from "../src/lib/db/schema";
import { processQuestionImages } from "../src/lib/images/process";
import { DEFAULT_SETTINGS } from "../src/lib/game/rules";

export const DEMO_CODE = "DEMO01";

type Palette = [string, string, string, string, string];
const PALETTES: Palette[] = [
  ["#0a0a0a", "#1a4ff1", "#fb87d0", "#f5f6fa", "#ffffff"],
  ["#0431b8", "#1a4ff1", "#ffd166", "#06d6a0", "#ffffff"],
  ["#f5f6fa", "#e3e5ee", "#1a4ff1", "#c2308f", "#0a0a0a"],
  ["#1f1300", "#3d2200", "#ff8800", "#ff2e63", "#fff3b0"],
  ["#0a192f", "#112240", "#00f0ff", "#64ffda", "#e6f1ff"],
  ["#121629", "#232946", "#eebbc3", "#b8c1ec", "#fffffe"],
  ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"],
  ["#3d0c11", "#7a1c2a", "#f2a65a", "#f7d08a", "#fdf6e3"],
];
const STYLES = ["geometric", "organic", "cyber", "abstract", "tide", "grid"] as const;

/** Small deterministic PRNG so every seed gives the same, distinct picture. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10_000) / 10_000;
  };
}

function svgCard(seed: number): string {
  const r = rng(seed * 7919);
  const [bg1, bg2, a1, a2, ink] = PALETTES[seed % PALETTES.length];
  const style = STYLES[Math.floor(seed / PALETTES.length) % STYLES.length];
  const n = (lo: number, hi: number) => Math.round(lo + r() * (hi - lo));
  const label = `<text x="40" y="570" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${ink}" opacity="0.55">sample ${String(seed).padStart(2, "0")}</text>`;
  let body = "";
  switch (style) {
    case "geometric":
      body = `<rect width="800" height="600" fill="${bg1}"/>
        <circle cx="${n(300, 500)}" cy="${n(220, 360)}" r="${n(120, 190)}" fill="${a1}" opacity="0.85"/>
        <polygon points="400,${n(70, 120)} ${n(580, 660)},470 ${n(140, 220)},470" fill="none" stroke="${a2}" stroke-width="14"/>
        <rect x="${n(240, 300)}" y="${n(190, 230)}" width="${n(220, 300)}" height="${n(150, 200)}" rx="22" fill="${bg2}" opacity="0.5"/>
        <circle cx="400" cy="290" r="${n(40, 70)}" fill="${a2}"/>`;
      break;
    case "organic":
      body = `<rect width="800" height="600" fill="${bg2}"/>
        <circle cx="${n(500, 650)}" cy="${n(110, 200)}" r="${n(50, 90)}" fill="${a2}" opacity="0.9"/>
        <path d="M0,${n(380, 460)} Q200,${n(280, 360)} 400,${n(380, 440)} T800,${n(340, 400)} L800,600 L0,600 Z" fill="${a1}" opacity="0.8"/>
        <path d="M0,${n(470, 510)} Q240,${n(400, 450)} 460,${n(480, 520)} T800,${n(440, 480)} L800,600 L0,600 Z" fill="${bg1}" opacity="0.75"/>`;
      break;
    case "cyber": {
      const lines = Array.from({ length: 6 }, (_, i) => `<line x1="0" y1="${(i + 1) * 90}" x2="800" y2="${(i + 1) * 90 + n(-30, 30)}"/>`).join("");
      body = `<rect width="800" height="600" fill="${bg1}"/>
        <g stroke="${a1}" stroke-opacity="0.3" stroke-width="2">${lines}</g>
        <rect x="190" y="130" width="420" height="340" rx="36" fill="${bg2}" stroke="${a2}" stroke-width="6"/>
        <circle cx="${n(300, 350)}" cy="280" r="${n(36, 56)}" fill="${a1}"/>
        <circle cx="${n(450, 500)}" cy="280" r="${n(36, 56)}" fill="${a2}"/>
        <path d="M300,${n(370, 395)} Q400,${n(420, 450)} 500,${n(370, 395)}" fill="none" stroke="${ink}" stroke-width="10" stroke-linecap="round"/>`;
      break;
    }
    case "abstract":
      body = `<rect width="800" height="600" fill="${bg1}"/>
        <circle cx="${n(180, 300)}" cy="${n(180, 280)}" r="${n(110, 160)}" fill="${a1}" opacity="0.7"/>
        <circle cx="${n(460, 580)}" cy="${n(300, 380)}" r="${n(130, 190)}" fill="${a2}" opacity="0.65"/>
        <path d="M120,480 C${n(200, 300)},150 ${n(480, 580)},150 680,480" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round"/>`;
      break;
    case "tide": {
      const waves = Array.from({ length: 5 }, (_, i) => {
        const y = 200 + i * 70;
        return `<path d="M0,${y} C200,${y - n(30, 80)} 400,${y + n(30, 80)} 800,${y}" fill="none" stroke="${i % 2 ? a1 : a2}" stroke-width="${n(8, 18)}"/>`;
      }).join("");
      body = `<rect width="800" height="600" fill="${bg2}"/><circle cx="${n(120, 680)}" cy="${n(80, 140)}" r="${n(40, 70)}" fill="${ink}"/>${waves}`;
      break;
    }
    case "grid": {
      const cells = Array.from({ length: 24 }, (_, i) => {
        const x = (i % 6) * 130 + 15;
        const y = Math.floor(i / 6) * 130 + 40;
        const fill = [a1, a2, bg2, ink][n(0, 3)];
        return r() > 0.5 ? `<rect x="${x}" y="${y}" width="110" height="110" rx="${n(0, 55)}" fill="${fill}"/>` : `<circle cx="${x + 55}" cy="${y + 55}" r="${n(20, 55)}" fill="${fill}"/>`;
      }).join("");
      body = `<rect width="800" height="600" fill="${bg1}"/>${cells}`;
      break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">${body}${label}</svg>`;
}

async function demoPng(seed: number) {
  return sharp(Buffer.from(svgCard(seed))).png().toBuffer();
}

type DemoQuestion =
  | { round: 1 | 4; prompt: string; correct: "AI" | "HUMAN"; seeds: [number] }
  | { round: 2 | 3; prompt: string; aiIndex: number; seeds: number[] };

const EXPLAIN = "Demo artwork. Replace it with real event images in the question bank.";
const QUESTIONS: DemoQuestion[] = [
  { round: 1, prompt: "AI-generated or made by a human?", correct: "AI", seeds: [1] },
  { round: 1, prompt: "AI-generated or made by a human?", correct: "HUMAN", seeds: [10] },
  { round: 1, prompt: "AI-generated or made by a human?", correct: "HUMAN", seeds: [19] },
  { round: 1, prompt: "AI-generated or made by a human?", correct: "AI", seeds: [28] },
  { round: 2, prompt: "One of these two is the AI imposter. Which one?", aiIndex: 1, seeds: [3, 12] },
  { round: 2, prompt: "One of these two is the AI imposter. Which one?", aiIndex: 0, seeds: [21, 30] },
  { round: 3, prompt: "Spot the AI imposter among four.", aiIndex: 2, seeds: [5, 14, 23, 32] },
  { round: 3, prompt: "Spot the AI imposter among four.", aiIndex: 3, seeds: [41, 7, 16, 25] },
  { round: 4, prompt: "Finale: AI or human? Faster answers score more.", correct: "HUMAN", seeds: [34] },
  { round: 4, prompt: "Finale: AI or human? Faster answers score more.", correct: "AI", seeds: [43] },
  { round: 4, prompt: "Finale: AI or human? Faster answers score more.", correct: "AI", seeds: [9] },
];

export async function seedDemoGame(db: NodePgDatabase<typeof schema>): Promise<{ gameId: string; questions: number }> {
  // Render first (CPU work), then write everything in one transaction.
  const rendered = await Promise.all(
    QUESTIONS.map(async (q) => ({ q, images: await processQuestionImages(await Promise.all(q.seeds.map(demoPng))) })),
  );

  const gameId = await db.transaction(async (tx) => {
    const lobby = {
      name: "Design Heist rehearsal",
      rehearsal: true,
      phase: "LOBBY",
      current_round: 1,
      active_question_id: null,
      active_type: null,
      active_prompt: null,
      active_options: [],
      active_correct_slot: null,
      active_slot_images: [],
      question_started_at: null,
      question_ends_at: null,
      timer_expired: false,
      auto_run: false,
      auto_next_at: null,
      auto_finish_phase: null,
      reveal: null,
      completed_question_ids: [],
      settings: DEFAULT_SETTINGS as unknown as Record<string, unknown>,
      // Players are deleted below.
      player_count: 0,
      answered_count: 0,
      eligible_ids: [],
      eligible_count: 0,
    };
    const [g] = await tx
      .insert(schema.game)
      .values({ code: DEMO_CODE, ...lobby })
      .onConflictDoUpdate({ target: schema.game.code, set: { ...lobby, updated_at: sql`now()` } })
      .returning({ id: schema.game.id });
    await tx.delete(schema.player).where(eq(schema.player.game_id, g.id));
    await tx.delete(schema.question).where(eq(schema.question.game_id, g.id));

    const totals: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0 };
    for (const { q, images } of rendered) {
      const position = totals[String(q.round)]++;
      const binary = q.round === 1 || q.round === 4;
      const [row] = await tx
        .insert(schema.question)
        .values({
          game_id: g.id,
          round: q.round,
          type: binary ? "binary" : "pick_ai",
          position,
          prompt: q.prompt,
          explanation: EXPLAIN,
          correct_answer: "correct" in q ? q.correct : null,
        })
        .returning({ id: schema.question.id });
      await tx.insert(schema.questionImage).values(
        images.map((img, i) => ({
          question_id: row.id,
          position: i,
          is_ai: "correct" in q ? q.correct === "AI" : i === q.aiIndex,
          mime: img.mime,
          bytes: img.bytes,
          width: img.width,
          height: img.height,
        })),
      );
    }
    await tx
      .update(schema.game)
      .set({ progress: { totals, completed: { "1": 0, "2": 0, "3": 0, "4": 0 } } })
      .where(eq(schema.game.id, g.id));
    return g.id;
  });
  console.log(`Demo game ${DEMO_CODE} is ready (${QUESTIONS.length} questions).`);
  return { gameId, questions: QUESTIONS.length };
}
