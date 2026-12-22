import { createRng, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "@sve/skins";
import type { SimulationResult } from "../contract";
import { choice } from "../fields";

const laneSchema = z.object({
  label: z.string().min(1).meta({ title: "Text above the lane" }),
  multiply: z.number().positive().default(1).meta({ title: "Multiply by" }),
  add: z.number().min(0).default(0).meta({ title: "Then add" }),
  start: z.number().int().positive().optional().meta({ title: "Starting balls", description: "When set, the formula applies from the second platform." }),
  grows: choice([{ value: "balls", label: "Number of balls" }, { value: "power", label: "Strength of one ball" }]).default("balls").meta({ title: "What grows" }),
});

export const mathraceParamsSchema = z.object({
  lanes: z.array(laneSchema).min(2).max(5).default([
    { label: "3x+15", multiply: 3, add: 15, grows: "balls" },
    { label: "4x+3", multiply: 4, add: 3, grows: "balls" },
    { label: "×5", multiply: 5, add: 0, grows: "balls" },
    { label: "+5000", multiply: 1, add: 5000, grows: "power" },
  ]).meta({ title: "Lanes" }),
  platforms: z.array(z.number().positive()).min(3).max(10).default([65, 700, 2800, 5000, 10_000, 20_000, 25_000, 28_000, 7_000_000]).meta({ title: "Platforms", description: "Hits each platform takes to break, top to bottom." }),
  hitsPerSec: z.number().positive().default(2.1).meta({ title: "Bounces per second" }),
  jump: z.number().min(20).max(330).default(230).meta({ title: "Jump height" }),
  maxSec: z.number().positive().default(70).meta({ title: "Time limit (seconds)" }),
});
export type MathraceParams = z.infer<typeof mathraceParamsSchema>;

/** Balls drawn per lane; beyond this each one stands for many. */
export const SHOWN_BALLS = 150;
const STEP_SEC = 1 / 60;
const TAIL_SEC = 3;
export const FALL_SEC = 0.32;

/** The time a lane spends on one platform. */
export interface Stint {
  platform: number;
  fromSec: number;
  toSec: number;
  balls: number;
  power: number;
}

export interface MathraceResult extends SimulationResult {
  lanes: Array<{ label: string; grows: "balls" | "power"; stints: Stint[]; finishSec: number; /** Hits per second of this lane. */ pace: number }>;
  platforms: readonly number[];
  jump: number;
}

/** Deterministic per-ball rhythm: bounce period and phase. */
export function ballRhythm(lane: number, ball: number, hitsPerSec: number, alone: boolean): { period: number; phase: number } {
  const rng = createRng(lane * 7919 + ball);
  // A lone heavy ball bounces low and fast, like the reference's power lane.
  const base = (alone ? 0.7 : 1) / hitsPerSec;
  return { period: base * rng.range(0.8, 1.2), phase: rng.next() };
}

/** Remaining health of a stint's platform at an instant. */
export function platformHealth(stint: Stint, lane: number, health: number, hitsPerSec: number, timeSec: number): number {
  const shown = Math.min(SHOWN_BALLS, stint.balls);
  const damage = (stint.balls / shown) * stint.power;
  const landedSec = stint.fromSec + FALL_SEC;
  if (timeSec <= landedSec) return health;
  let hits = 0;
  for (let ball = 0; ball < shown; ball += 1) {
    const { period, phase } = ballRhythm(lane, ball, hitsPerSec, shown === 1);
    hits += Math.floor((timeSec - landedSec) / period + phase);
  }
  return health - hits * damage;
}

/** Formulas race to break every platform; each break applies the formula again. */
export function simulateMathrace(params: MathraceParams, seed: string, skin: Skin): MathraceResult {
  if (skin.factions.length < params.lanes.length) {
    throw new Error(`${params.lanes.length} lanes need as many lane colors; "${skin.id}" has ${skin.factions.length}`);
  }
  const rng = createRng(seed);
  const events: SimEvent[] = [];
  const lanes = params.lanes.map((config, index) => {
    const pace = params.hitsPerSec * rng.range(0.92, 1.08);
    let balls = config.start ?? 1;
    let power = config.grows === "power" ? 0 : 1;
    let timeSec = 0;
    const stints: Stint[] = [];
    params.platforms.forEach((health, platform) => {
      if (platform > 0 || config.start === undefined) {
        if (config.grows === "balls") balls = Math.round(balls * config.multiply + config.add);
        else power = Math.round(power * config.multiply + config.add);
      }
      const stint: Stint = { platform, fromSec: timeSec, toSec: Infinity, balls, power };
      while (platformHealth(stint, index, health, pace, timeSec) > 0 && timeSec < params.maxSec * 2) timeSec += STEP_SEC;
      stint.toSec = timeSec;
      stints.push(stint);
    });
    return { label: config.label, grows: config.grows, stints, finishSec: timeSec, pace };
  });
  const order = lanes.map((lane, index) => ({ index, finishSec: lane.finishSec })).sort((a, b) => a.finishSec - b.finishSec);
  const first = order[0];
  const second = order[1];
  const decidedSec = Math.min(params.maxSec, first?.finishSec ?? params.maxSec);
  const winner = first && first.finishSec <= params.maxSec ? first.index : null;

  const laneX = (index: number): number => 175 + (index * 730) / Math.max(1, lanes.length - 1);
  lanes.forEach((lane, index) => {
    for (const stint of lane.stints) {
      if (stint.toSec > decidedSec) break;
      events.push({ timeSec: stint.toSec, type: "break", x: laneX(index), y: platformY(stint.platform), intensity: 0.5 + stint.platform * 0.06, actor: index, value: stint.platform });
    }
    // Impacts are thinned to what the ear can separate.
    for (const stint of lane.stints) {
      const shown = Math.min(8, stint.balls);
      for (let ball = 0; ball < shown; ball += 1) {
        const { period, phase } = ballRhythm(index, ball, lane.pace, stint.balls === 1);
        for (let hit = 1; ; hit += 1) {
          const timeSec = stint.fromSec + FALL_SEC + (hit - phase) * period;
          if (timeSec >= Math.min(stint.toSec, decidedSec)) break;
          events.push({ timeSec, type: "bounce", x: laneX(index), y: platformY(stint.platform), intensity: 0.3 + Math.min(0.5, stint.platform * 0.05), actor: index });
        }
      }
    }
  });
  if (winner !== null) events.push({ timeSec: decidedSec, type: "victory", intensity: 1, actor: winner });
  events.sort((a, b) => a.timeSec - b.timeSec);

  const leaders = new Set<number>();
  for (let timeSec = 2; timeSec < decidedSec; timeSec += 0.5) {
    const reached = lanes.map((lane) => lane.stints.filter((stint) => stint.toSec <= timeSec).length);
    leaders.add(reached.indexOf(Math.max(...reached)));
  }
  return {
    durationSec: decidedSec + TAIL_SEC,
    decidedSec,
    events,
    winner,
    stats: {
      decidedSec,
      winner: winner === null ? null : (lanes[winner]?.label ?? null),
      marginSec: first && second ? second.finishSec - first.finishSec : null,
      winnerLedEarly: winner !== null && lanes[winner]?.stints[2] !== undefined
        && lanes.every((lane) => (lane.stints[2]?.toSec ?? 0) >= (lanes[winner]?.stints[2]?.toSec ?? 0)),
      leaders: leaders.size,
    },
    lanes,
    platforms: params.platforms,
    jump: params.jump,
  };
}

export const LANES = { top: 330, bottom: 1650, firstPlatform: 748, gap: 102 };
export const platformY = (platform: number): number => LANES.firstPlatform + platform * LANES.gap;
