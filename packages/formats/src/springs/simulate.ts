import { createRng, deterministicSinCos, smoothstep, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { SimulationResult } from "../contract";

export const springsParamsSchema = z.object({
  eggs: z.number().int().min(10).max(36).default(24).meta({ title: "Number of balls", description: "Each one swings between two springs." }),
  periodSec: z.number().positive().default(1.5).meta({ title: "Seconds per swing" }),
  holdSec: z.number().positive().default(3).meta({ title: "Seconds per figure", description: "How long each figure holds before drifting into the next." }),
});
export type SpringsParams = z.infer<typeof springsParamsSchema>;

export const RING = { x: 540, y: 935, radius: 412, springRest: 250, swing: 292 };
const DRIFT_SEC = 1.5;
const TAIL_SEC = 2.4;
const FIRST_SEC = 0.2;

export interface SpringsResult extends SimulationResult {
  eggs: number;
  periodSec: number;
  /** Launch time per egg. */
  launchSec: number[];
  direction: 1 | -1;
  /** Symmetry of the figure at an instant; 0 means every egg moves as one. */
  orderAt(simSec: number): number;
  /** Offset of an egg from the center along its diameter. */
  offsetAt(egg: number, simSec: number): number;
  angleOf(egg: number): number;
}

/**
 * Every egg oscillates through the center on its own diameter. A phase lag
 * proportional to the angle draws a ring (order 1), a figure eight (2), a
 * trefoil (3) and so on; the show ends when all eggs meet at the center.
 */
export function simulateSprings(params: SpringsParams, seed: string): SpringsResult {
  const rng = createRng(seed);
  const { eggs, periodSec, holdSec } = params;
  const direction = rng.chance(0.5) ? 1 : -1;
  const orders = [1, 2, 3, 4, 5].filter((order) => order === 1 || order === 2 || rng.chance(0.75));
  const figures = [...orders, 0];

  const angleOf = (egg: number): number => -Math.PI / 2 + (direction * egg * Math.PI) / eggs;
  const lagOf = (egg: number): number => (egg * Math.PI) / eggs;
  const launchSec = Array.from({ length: eggs }, (_, egg) => {
    // The first round trips are watched one by one, then the pace picks up.
    const earliest = egg === 0 ? 0 : periodSec * Math.min(egg, 3) + Math.max(0, egg - 3) * periodSec * 0.36;
    const phase = (earliest / periodSec) * Math.PI * 2 + lagOf(egg);
    return FIRST_SEC + earliest + ((Math.ceil(phase / (Math.PI * 2) - 1e-6) * Math.PI * 2 - phase) / (Math.PI * 2)) * periodSec;
  });
  const completeSec = Math.max(...launchSec) + periodSec;

  const orderAt = (simSec: number): number => {
    const elapsed = simSec - completeSec - holdSec * 0.5;
    if (elapsed <= 0) return figures[0] ?? 1;
    const slot = Math.min(figures.length - 2, Math.floor(elapsed / (holdSec + DRIFT_SEC)));
    const local = elapsed - slot * (holdSec + DRIFT_SEC);
    const from = figures[slot] ?? 0;
    const to = figures[slot + 1] ?? from;
    return from + (to - from) * smoothstep(Math.min(1, local / DRIFT_SEC));
  };
  const offsetAt = (egg: number, simSec: number): number =>
    deterministicSinCos(((simSec - FIRST_SEC) / periodSec) * Math.PI * 2 + orderAt(simSec) * lagOf(egg)).cos * RING.swing;

  const syncedSec = completeSec + holdSec * 0.5 + (figures.length - 2) * (holdSec + DRIFT_SEC) + DRIFT_SEC;
  // After two shared beats the eggs collide at a quarter phase, the center.
  const cycles = Math.ceil((syncedSec - FIRST_SEC) / periodSec - 0.25) + 2;
  const decidedSec = FIRST_SEC + (cycles + 0.25) * periodSec;

  const events: SimEvent[] = [];
  const step = 1 / 120;
  for (let egg = 0; egg < eggs; egg += 1) {
    const from = launchSec[egg] ?? 0;
    const place = deterministicSinCos(angleOf(egg));
    events.push({ timeSec: from, type: "spawn", x: RING.x + place.cos * RING.swing, y: RING.y + place.sin * RING.swing, intensity: 0.8, actor: egg });
    for (let timeSec = from + step; timeSec < decidedSec; timeSec += step) {
      const before = offsetAt(egg, timeSec - step);
      const now = offsetAt(egg, timeSec);
      const after = offsetAt(egg, timeSec + step);
      if (Math.abs(now) < Math.abs(before) || Math.abs(now) <= Math.abs(after) || Math.abs(now) < RING.springRest) continue;
      const side = Math.sign(now);
      events.push({
        timeSec, type: "note", x: RING.x + place.cos * RING.radius * side, y: RING.y + place.sin * RING.radius * side,
        intensity: 0.55, actor: egg, value: Math.round((egg / eggs) * 9) + (side > 0 ? 0 : 2), target: side > 0 ? 1 : 0,
      });
    }
  }
  events.push({ timeSec: decidedSec, type: "victory", x: RING.x, y: RING.y, intensity: 1 });
  events.sort((a, b) => a.timeSec - b.timeSec);

  return {
    durationSec: decidedSec + TAIL_SEC,
    decidedSec,
    events,
    winner: null,
    stats: { decidedSec, figures: orders.join(">"), springs: eggs * 2 },
    eggs, periodSec, launchSec, direction, orderAt, offsetAt, angleOf,
  };
}
