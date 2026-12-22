import { clamp, createRng, type SimEvent } from "@sve/core";
import type { Skin } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { FLASK } from "../flask";
import { simulatePile, type PilePiece } from "../pile";

export const evolveParamsSchema = z.object({
  dropEverySec: z.number().positive().default(0.6).meta({ title: "Seconds between drops" }),
  gravity: z.number().positive().default(1500).meta({ title: "Gravity", description: "Higher values make characters fall faster." }),
  bounce: z.number().min(0).max(0.9).default(0.3).meta({ title: "Bounciness" }),
  maxSec: z.number().positive().default(62).meta({ title: "Time limit (seconds)" }),
});
export type EvolveParams = z.infer<typeof evolveParamsSchema>;

/** How long the last form fills the glass before breaking it. */
export const HOLD_SEC = 1.7;
const TAIL_SEC = HOLD_SEC + 3.6;
export const FINAL_RADIUS = 425;
const FIRST_RADIUS = 58;
const LARGEST_RADIUS = 176;

/** Whole-pixel radius of a form while it is still inside the pile. */
export const radiusOf = (tier: number, tiers: number): number =>
  tier >= tiers - 1 ? FINAL_RADIUS : Math.round(FIRST_RADIUS * (LARGEST_RADIUS / FIRST_RADIUS) ** (tier / (tiers - 2)));

/** Points for reaching a form: 25, 100, 300... growing with rarity. */
const pointsFor = (tier: number): number => Math.round((25 * 3 ** (tier - 1)) / 25) * 25;

export interface EvolveResult extends SimulationResult {
  fighters: PilePiece[];
  tiers: number;
  scores: Array<{ timeSec: number; total: number }>;
  /** First time each form appeared. */
  reachedSec: number[];
}

/** Characters pile up in the flask; every merge scores and speaks. */
export function simulateEvolve(params: EvolveParams, seed: string, skin: Skin): EvolveResult {
  const tiers = skin.factions.length;
  const { pieces, merges, impacts, decidedSec } = simulatePile(
    {
      tiers, radiusOf: (tier) => radiusOf(tier, tiers),
      dropEverySec: params.dropEverySec, dropSpeed: 420, spread: { x: 58, vx: 90 },
      gravity: params.gravity, bounce: params.bounce, pop: 260,
      maxSec: params.maxSec, tailSec: TAIL_SEC, finalTakesOver: true,
    },
    createRng(seed),
  );
  const events: SimEvent[] = impacts.map(({ timeSec, against, tier, x, y, speed }) => ({
    timeSec, type: against === "glass" ? "hit" : "bounce", x, y, intensity: clamp(speed / 1450, 0.15, 0.7), actor: tier,
  }));
  const reachedSec = Array.from({ length: tiers }, (_, tier) => (tier === 0 ? 0 : Infinity));
  const scores: EvolveResult["scores"] = [{ timeSec: 0, total: 0 }];
  let total = 0;
  for (const { timeSec, tier, x, y } of merges) {
    total += pointsFor(tier);
    scores.push({ timeSec, total });
    // Higher forms speak lower.
    events.push({ timeSec, type: "merge", x, y, intensity: 0.55 + (0.45 * tier) / tiers, actor: tier, value: tiers - 1 - tier });
    if (reachedSec[tier] !== Infinity) continue;
    reachedSec[tier] = timeSec;
    if (tier > 1) events.push({ timeSec: timeSec + 0.05, type: "powerup", x, y, intensity: 0.6, actor: tier });
  }
  const finished = decidedSec !== Infinity;
  if (finished) {
    const timeSec = decidedSec + HOLD_SEC;
    events.push({ timeSec, type: "break", x: FLASK.x, y: FLASK.y, intensity: 1 });
    events.push({ timeSec, type: "victory", x: FLASK.x, y: FLASK.y, intensity: 1, actor: tiers - 1 });
  }
  events.sort((a, b) => a.timeSec - b.timeSec);
  return {
    durationSec: finished ? decidedSec + TAIL_SEC : params.maxSec,
    decidedSec: finished ? decidedSec : params.maxSec,
    events,
    winner: finished ? tiers - 1 : null,
    stats: { finished, decidedSec: finished ? decidedSec : null, score: total, reached: reachedSec.filter(Number.isFinite).length, dropped: pieces.filter(({ tier }) => tier === 0).length },
    fighters: pieces, tiers, scores, reachedSec,
  };
}
