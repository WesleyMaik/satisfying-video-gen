import { clamp, createRng, deterministicSinCos, vectorLength, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/** Parameters of the radial springs escalation format. */
export const springsParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated springs parameters. */
export type SpringsParams = z.infer<typeof springsParamsSchema>;
/** Circular container in simulation units. */
export const SPRINGS_CONTAINER = { x: 460, y: 590, radius: 430 };
/** Ball radius in simulation units. */
export const SPRINGS_BALL_RADIUS = 34;
const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;

/** One recorded springs instant. */
export interface SpringsSnapshot {
  timeSec: number;
  ball: Float32Array;
  springAngles: Float32Array;
  laps: number;
  hits: number;
}
/** Outcome of a springs simulation. */
export interface SpringsResult {
  params: SpringsParams;
  seed: string;
  durationSec: number;
  snapshots: SpringsSnapshot[];
  events: SimEvent[];
  stats: { laps: number; hits: number; springs: number; storyBeats: number };
}

/** Runs one deterministic radial springs escalation. */
export function simulateSprings(
  input: Partial<SpringsParams>,
  seed: string,
  recordSnapshots = true,
): SpringsResult {
  const params = springsParamsSchema.parse(input);
  const rng = createRng(seed);
  const events: SimEvent[] = [];
  const snapshots: SpringsSnapshot[] = [];
  const durationSec = params.targetDurationSec;
  const battleEndSec = durationSec - 2.5;
  const position = { x: SPRINGS_CONTAINER.x, y: SPRINGS_CONTAINER.y - 300 };
  const velocity = { x: rng.range(430, 510), y: rng.range(-40, 80) };
  const springAngles: number[] = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2);
  const cooldowns = new Map<number, number>();
  let laps = 0;
  let hits = 0;
  let storyBeats = 0;
  let angleTravel = 0;
  let previousAngle = Math.atan2(position.y - SPRINGS_CONTAINER.y, position.x - SPRINGS_CONTAINER.x);
  const storySeen = new Set<string>();

  for (let timeSec = 0; timeSec <= durationSec; timeSec += STEP_SEC) {
    if (recordSnapshots) {
      snapshots.push({
        timeSec,
        ball: new Float32Array([position.x, position.y, velocity.x, velocity.y]),
        springAngles: new Float32Array(springAngles),
        laps,
        hits,
      });
    }
    if (timeSec < INTRO_SEC || timeSec >= battleEndSec) continue;
    for (let sub = 0; sub < 2; sub += 1) {
      const dt = STEP_SEC / 2;
      velocity.y += 620 * dt;
      position.x += velocity.x * dt;
      position.y += velocity.y * dt;
      const dx = position.x - SPRINGS_CONTAINER.x;
      const dy = position.y - SPRINGS_CONTAINER.y;
      const distance = Math.max(1, vectorLength(dx, dy));
      const nx = dx / distance;
      const ny = dy / distance;
      if (distance > SPRINGS_CONTAINER.radius - SPRINGS_BALL_RADIUS) {
        position.x = SPRINGS_CONTAINER.x + nx * (SPRINGS_CONTAINER.radius - SPRINGS_BALL_RADIUS);
        position.y = SPRINGS_CONTAINER.y + ny * (SPRINGS_CONTAINER.radius - SPRINGS_BALL_RADIUS);
        const normalVelocity = velocity.x * nx + velocity.y * ny;
        if (normalVelocity > 0) {
          velocity.x -= 2.04 * normalVelocity * nx;
          velocity.y -= 2.04 * normalVelocity * ny;
          hits += 1;
          events.push({ timeSec, type: "collide", position: { ...position }, intensity: clamp(normalVelocity / 650, 0.25, 1) });
        }
      }
      springAngles.forEach((angle, index) => {
        if (timeSec < (cooldowns.get(index) ?? 0)) return;
        const { sin, cos } = deterministicSinCos(angle);
        const inner = { x: SPRINGS_CONTAINER.x + cos * (SPRINGS_CONTAINER.radius - 132), y: SPRINGS_CONTAINER.y + sin * (SPRINGS_CONTAINER.radius - 132) };
        const outer = { x: SPRINGS_CONTAINER.x + cos * (SPRINGS_CONTAINER.radius - 16), y: SPRINGS_CONTAINER.y + sin * (SPRINGS_CONTAINER.radius - 16) };
        const segmentX = outer.x - inner.x;
        const segmentY = outer.y - inner.y;
        const t = clamp(((position.x - inner.x) * segmentX + (position.y - inner.y) * segmentY) / (segmentX ** 2 + segmentY ** 2), 0, 1);
        const closestX = inner.x + segmentX * t;
        const closestY = inner.y + segmentY * t;
        const hitDx = position.x - closestX;
        const hitDy = position.y - closestY;
        const hitDistance = vectorLength(hitDx, hitDy);
        if (hitDistance < SPRINGS_BALL_RADIUS + 9 && hitDistance > 0.01) {
          const hx = hitDx / hitDistance;
          const hy = hitDy / hitDistance;
          const normalVelocity = velocity.x * hx + velocity.y * hy;
          position.x = closestX + hx * (SPRINGS_BALL_RADIUS + 9);
          position.y = closestY + hy * (SPRINGS_BALL_RADIUS + 9);
          velocity.x -= 2.18 * normalVelocity * hx;
          velocity.y -= 2.18 * normalVelocity * hy;
          cooldowns.set(index, timeSec + 0.28);
          hits += 1;
          events.push({ timeSec, type: "collide", position: { ...position }, intensity: clamp(Math.abs(normalVelocity) / 560, 0.35, 1), label: undefined });
        }
      });
      const speed = vectorLength(velocity.x, velocity.y);
      if (speed > 790) {
        velocity.x *= 790 / speed;
        velocity.y *= 790 / speed;
      } else if (speed < 370 && speed > 0) {
        velocity.x *= 370 / speed;
        velocity.y *= 370 / speed;
      }
    }
    const angle = Math.atan2(position.y - SPRINGS_CONTAINER.y, position.x - SPRINGS_CONTAINER.x);
    let delta = angle - previousAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    angleTravel += Math.abs(delta);
    previousAngle = angle;
    if (angleTravel >= Math.PI * 2) {
      angleTravel -= Math.PI * 2;
      laps += 1;
      springAngles.push(rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2));
      events.push({ timeSec, type: "milestone", position: { ...position }, intensity: 0.8, label: `LAP ${laps} · +2 SPRINGS` });
      const story = (key: string, label: string): void => {
        if (storySeen.has(key)) return;
        storySeen.add(key);
        storyBeats += 1;
        events.push({ timeSec, type: "story", position: { ...position }, intensity: 0.95, label });
      };
      if (springAngles.length >= 18) story("silly", "THIS IS GETTING SILLY");
      if (springAngles.length >= 30) story("overload", "SPRING OVERLOAD!");
    }
  }
  events.push({ timeSec: battleEndSec, type: "victory", position: { ...position }, intensity: 1, label: `${springAngles.length} SPRINGS SURVIVED` });
  return { params, seed, durationSec, snapshots, events, stats: { laps, hits, springs: springAngles.length, storyBeats } };
}

/** Scores a springs run by laps, hits and story beats. */
export function scoreSpringsResult(result: SpringsResult): number {
  return result.stats.laps * 18 + result.stats.hits * 0.7 + result.stats.storyBeats * 12;
}
/** Mines springs seeds. */
export function mineSpringsSeeds(input: Partial<SpringsParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateSprings(input, seed, false);
    return { seed, score: scoreSpringsResult(result), durationSec: result.durationSec, ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for a springs video. */
export function describeSprings(skin: Skin, result: SpringsResult) {
  return {
    title: `How many springs can it survive? (${skin.name})`,
    description: `${result.stats.laps} laps, ${result.stats.hits} hits, ${result.stats.springs} springs. Comment your lap.`,
    hashtags: ["#satisfying", "#physics", "#springs"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
