import { createRng, deterministicSinCos, vectorLength, type Rng, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import { z } from "zod";
import type { Skin } from "@sve/skins";
import type { SimulationResult } from "../contract";
import { placeOnNotes } from "./follow-song";
import { ARM, JOINT_REACH, PIVOT, POD_TOP, REACH, STEP_SEC, swing, type Pod, type Pose } from "./swing";

export const groveParamsSchema = z.object({
  trees: z.number().int().min(20).max(90).default(62).meta({ title: "Plants to cover the island" }),
  pods: z.number().int().min(2).max(10).default(5).meta({ title: "Seed pods" }),
  maxSec: z.number().positive().default(70).meta({ title: "Time limit (seconds)" }),
});
export type GroveParams = z.infer<typeof groveParamsSchema>;

export const ISLAND = { x: 540, y: 1220, halfWidth: 480, halfHeight: 200 };
const RECORD_EVERY = 2;
const TAIL_SEC = 3.6;
/** A pod that shows for less than this pops before it is seen. */
const RUSHED_SEC = 0.3;
export const SEED_FALL_SEC = 0.75;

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
  /** Hits fall on the notes of a song, so the edit must not bend time. */
  followsSong: boolean;
}

/** Pods wait at random spots; a hit happens whenever the arm gets there. */
function popFreely(poses: readonly Pose[], params: GroveParams, rng: Rng, onHit: (pod: Pod) => void): Pod[] {
  const pods: Pod[] = [];
  let live: Pod[] = [];
  let hits = 0;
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

  for (let step = 0; hits < params.trees; step += 1) {
    const timeSec = step * STEP_SEC;
    const pose = poses[step];
    if (!pose || timeSec >= params.maxSec) break;
    for (const pod of live) {
      if (timeSec < pod.fromSec + 0.15 || hits === params.trees) continue;
      const near = Math.min(vectorLength(pod.x - pose.tip.x, pod.y - pose.tip.y), vectorLength(pod.x - pose.joint.x, pod.y - pose.joint.y) + REACH - JOINT_REACH);
      if (near > REACH) continue;
      pod.hitSec = timeSec;
      hits += 1;
      onHit(pod);
      if (hits < params.trees) addPod(timeSec + rng.range(0.1, 0.5));
    }
    live = live.filter((pod) => pod.hitSec === Infinity);
  }
  return pods;
}

/**
 * A chaotic double pendulum pops seed pods; every pop is a note and a tree.
 * With the notes of a song, the pods sit where the arm will be at each one.
 */
export function simulateGrove(params: GroveParams, seed: string, skin: Skin): GroveResult {
  const rng = createRng(seed);
  const poses = swing([rng.range(2, 2.9), rng.range(2.2, 3.6), 0, 0], params.maxSec);
  const notes = (skin.audio.song?.notes ?? []).filter(([timeSec]) => timeSec < params.maxSec - TAIL_SEC).slice(0, params.trees);
  const followsSong = notes.length > 0;
  const goal = followsSong ? notes.length : params.trees;
  const trees: Tree[] = [];
  const events: SimEvent[] = [];
  let decidedSec = Infinity;
  let slowestGapSec = 0;
  let lastHitSec = 0;

  const onHit = ({ x, y, hitSec: timeSec }: Pod, midi?: number): void => {
    slowestGapSec = Math.max(slowestGapSec, timeSec - lastHitSec);
    lastHitSec = timeSec;
    const place = plant(trees, rng);
    trees.push({ ...place, kind: rng.int(0, 5), size: rng.range(0.85, 1.2), fromX: x, fromY: y, hitSec: timeSec });
    events.push({ timeSec, type: "note", x, y, intensity: 0.9, value: trees.length % 12, ...(midi === undefined ? {} : { midi }) });
    events.push({ timeSec: timeSec + SEED_FALL_SEC, type: "spawn", ...place, intensity: 0.5 });
    if (trees.length < goal) return;
    decidedSec = timeSec + SEED_FALL_SEC + 0.1;
    events.push({ timeSec: decidedSec, type: "victory", x: ISLAND.x, y: ISLAND.y, intensity: 1 });
  };

  const pods = followsSong ? placeOnNotes(poses, notes.map(([timeSec]) => timeSec), rng) : popFreely(poses, params, rng, onHit);
  if (followsSong) pods.forEach((pod, i) => onHit(pod, notes[i]?.[1]));

  const arm = new Recording(STEP_SEC * RECORD_EVERY);
  const endSec = Math.min(decidedSec + TAIL_SEC, params.maxSec);
  const ending = poses.findIndex((_, step) => step * STEP_SEC >= endSec);
  poses.slice(0, ending + 1).forEach(({ joint, tip }, step) => {
    if (step % RECORD_EVERY === 0) arm.push([joint.x, joint.y, tip.x, tip.y]);
  });
  events.sort((a, b) => a.timeSec - b.timeSec);
  const rushed = pods.filter((pod) => pod.hitSec - pod.fromSec < RUSHED_SEC).length;
  return {
    durationSec: (arm.length - 1) * STEP_SEC * RECORD_EVERY,
    decidedSec: Math.min(decidedSec, params.maxSec),
    events,
    winner: null,
    stats: { finished: decidedSec !== Infinity, decidedSec: Math.min(decidedSec, params.maxSec), slowestGapSec, ...(followsSong ? { rushed } : {}) },
    arm, pods, trees, goal, followsSong,
  };
}

/** Best of several candidates, so trees cover the island instead of clumping. */
function plant(trees: readonly Tree[], rng: Rng): { x: number; y: number } {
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
