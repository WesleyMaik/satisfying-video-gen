import { createRng, deterministicSinCos, vectorLength, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import { z } from "zod";
import type { SimulationResult } from "../contract";

export const groveParamsSchema = z.object({
  trees: z.number().int().min(20).max(90).default(62).meta({ title: "Plants to cover the island" }),
  pods: z.number().int().min(2).max(10).default(5).meta({ title: "Seed pods" }),
  maxSec: z.number().positive().default(70).meta({ title: "Time limit (seconds)" }),
});
export type GroveParams = z.infer<typeof groveParamsSchema>;

export const PIVOT = { x: 540, y: 590 };
export const ARM = 148;
export const ISLAND = { x: 540, y: 1220, halfWidth: 480, halfHeight: 200 };
const STEP_SEC = 1 / 240;
const RECORD_EVERY = 2;
const GRAVITY = 1500;
const REACH = 46;
const TAIL_SEC = 3.6;
/** Pods stay below the counter. */
const POD_TOP = 390;
export const SEED_FALL_SEC = 0.75;

export interface Pod {
  x: number;
  y: number;
  fromSec: number;
  hitSec: number;
}
export interface Tree {
  x: number;
  y: number;
  kind: number;
  size: number;
  fromX: number;
  fromY: number;
  hitSec: number;
}
export interface GroveResult extends SimulationResult {
  /** Joint x, y then tip x, y. */
  arm: Recording;
  pods: Pod[];
  trees: Tree[];
  goal: number;
}

type State = readonly [a1: number, a2: number, w1: number, w2: number];

/** Equations of motion of two equal rods with equal masses. */
function derivative([a1, a2, w1, w2]: State): State {
  const g = GRAVITY / ARM;
  const delta = deterministicSinCos(a1 - a2);
  const first = deterministicSinCos(a1).sin;
  const skew = deterministicSinCos(a1 - 2 * a2).sin;
  const denominator = 3 - deterministicSinCos(2 * a1 - 2 * a2).cos;
  const acceleration1 = (-3 * g * first - g * skew - 2 * delta.sin * (w2 * w2 + w1 * w1 * delta.cos)) / denominator;
  const acceleration2 = (2 * delta.sin * (2 * w1 * w1 + 2 * g * deterministicSinCos(a1).cos + w2 * w2 * delta.cos)) / denominator;
  return [w1, w2, acceleration1, acceleration2];
}

function advance(state: State, dt: number): State {
  const offset = (slope: State, scale: number): State => [
    state[0] + slope[0] * scale, state[1] + slope[1] * scale, state[2] + slope[2] * scale, state[3] + slope[3] * scale,
  ];
  const k1 = derivative(state);
  const k2 = derivative(offset(k1, dt / 2));
  const k3 = derivative(offset(k2, dt / 2));
  const k4 = derivative(offset(k3, dt));
  const blend = (i: 0 | 1 | 2 | 3): number => state[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return [blend(0), blend(1), blend(2), blend(3)];
}

/** A chaotic double pendulum pops seed pods; every pop is a note and a tree. */
export function simulateGrove(params: GroveParams, seed: string): GroveResult {
  const rng = createRng(seed);
  let state: State = [rng.range(2, 2.9), rng.range(2.2, 3.6), 0, 0];
  const arm = new Recording(STEP_SEC * RECORD_EVERY);
  const pods: Pod[] = [];
  const trees: Tree[] = [];
  const events: SimEvent[] = [];
  let live: Pod[] = [];
  let decidedSec = Infinity;
  let slowestGapSec = 0;
  let lastHitSec = 0;

  const addPod = (fromSec: number): void => {
    let [x, y] = [PIVOT.x, 0];
    while (y < POD_TOP) {
      const heading = deterministicSinCos(rng.range(0, Math.PI * 2));
      const distance = rng.range(ARM * 0.7, ARM * 1.92);
      [x, y] = [PIVOT.x + heading.cos * distance, PIVOT.y + heading.sin * distance];
    }
    const pod = { x, y, fromSec, hitSec: Infinity };
    pods.push(pod);
    live.push(pod);
  };
  for (let i = 0; i < params.pods; i += 1) addPod(0);

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    const first = deterministicSinCos(state[0]);
    const second = deterministicSinCos(state[1]);
    const joint = { x: PIVOT.x + first.sin * ARM, y: PIVOT.y + first.cos * ARM };
    const tip = { x: joint.x + second.sin * ARM, y: joint.y + second.cos * ARM };
    if (step % RECORD_EVERY === 0) arm.push([joint.x, joint.y, tip.x, tip.y]);
    if (timeSec >= Math.min(decidedSec + TAIL_SEC, params.maxSec)) break;

    for (const pod of live) {
      if (timeSec < pod.fromSec + 0.15 || decidedSec !== Infinity) continue;
      const near = Math.min(vectorLength(pod.x - tip.x, pod.y - tip.y), vectorLength(pod.x - joint.x, pod.y - joint.y) + 12);
      if (near > REACH) continue;
      pod.hitSec = timeSec;
      slowestGapSec = Math.max(slowestGapSec, timeSec - lastHitSec);
      lastHitSec = timeSec;
      const place = plant(trees, rng);
      trees.push({ ...place, kind: rng.int(0, 5), size: rng.range(0.85, 1.2), fromX: pod.x, fromY: pod.y, hitSec: timeSec });
      events.push({ timeSec, type: "note", x: pod.x, y: pod.y, intensity: 0.9, value: trees.length % 12 });
      events.push({ timeSec: timeSec + SEED_FALL_SEC, type: "spawn", ...place, intensity: 0.5 });
      if (trees.length === params.trees) {
        decidedSec = timeSec + SEED_FALL_SEC + 0.1;
        events.push({ timeSec: decidedSec, type: "victory", x: ISLAND.x, y: ISLAND.y, intensity: 1 });
      } else addPod(timeSec + rng.range(0.1, 0.5));
    }
    live = live.filter((pod) => pod.hitSec === Infinity);
    state = advance(state, STEP_SEC);
  }
  events.sort((a, b) => a.timeSec - b.timeSec);
  return {
    durationSec: (arm.length - 1) * STEP_SEC * RECORD_EVERY,
    decidedSec: Math.min(decidedSec, params.maxSec),
    events,
    winner: null,
    stats: { finished: decidedSec !== Infinity, decidedSec: Math.min(decidedSec, params.maxSec), slowestGapSec },
    arm, pods, trees, goal: params.trees,
  };
}

/** Best of several candidates, so trees cover the island instead of clumping. */
function plant(trees: readonly Tree[], rng: ReturnType<typeof createRng>): { x: number; y: number } {
  let best = { x: ISLAND.x, y: ISLAND.y };
  let bestGap = -1;
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const heading = deterministicSinCos(rng.range(0, Math.PI * 2));
    const spread = Math.sqrt(rng.next()) * 0.9;
    const spot = { x: ISLAND.x + heading.cos * ISLAND.halfWidth * spread, y: ISLAND.y + heading.sin * ISLAND.halfHeight * spread };
    const gap = Math.min(Infinity, ...trees.map((tree) => vectorLength(tree.x - spot.x, (tree.y - spot.y) * 2)));
    if (gap > bestGap) [best, bestGap] = [spot, gap];
  }
  return best;
}
