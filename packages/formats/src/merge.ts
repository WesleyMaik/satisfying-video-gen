import { clamp, createRng, vectorLength, type SimEvent, type Vec2 } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/**
 * Parameters of the merge evolution ladder: small balls drop into a neon
 * circular container and two balls of the same tier merge into the next
 * tier, climbing from a house to a planet before the timer ends.
 */
export const mergeParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
  spawnIntervalSec: z.number().positive().default(0.52),
});

/** Validated merge parameters. */
export type MergeParams = z.infer<typeof mergeParamsSchema>;

/** Arena size in simulation units; rendering scales it to the frame. */
export const MERGE_ARENA = { width: 920, height: 1180 };

/** Circular container the balls live in, in arena coordinates. */
export const MERGE_CONTAINER = { x: 460, y: 590, radius: 430 };

/** Opening hold before the first ball drops. */
export const MERGE_INTRO_SEC = 1.4;

const STEP_SEC = 1 / 30;
const SUBSTEPS = 2;
const VICTORY_TAIL_SEC = 2.5;
const GRAVITY = 620;

/**
 * Evolution ladder from smallest to final form. Labels and glyphs are
 * original format content; the skin still supplies palette and audio.
 */
export const MERGE_TIERS = [
  { label: "House", glyph: "🏠", color: "#8be9fd" },
  { label: "Village", glyph: "🏘️", color: "#3ddc84" },
  { label: "Town", glyph: "🏙️", color: "#38b6ff" },
  { label: "City", glyph: "🌆", color: "#b388ff" },
  { label: "Country", glyph: "🗺️", color: "#ffb703" },
  { label: "Empire", glyph: "👑", color: "#ff7a18" },
  { label: "Planet", glyph: "🪐", color: "#ff5d8f" },
] as const;

/** Radius of a ball at a tier, in arena units. */
export function mergeTierRadius(tier: number): number {
  return 29 * Math.pow(1.31, tier);
}

interface MergeBall {
  id: number;
  tier: number;
  position: Vec2;
  velocity: Vec2;
  ageSec: number;
}

/** One recorded merge instant, ready for rendering. */
export interface MergeSnapshot {
  timeSec: number;
  /** Flat [x, y, radius, tier] quadruples, one per ball. */
  balls: Float32Array;
  counts: number[];
  maxTier: number;
  merges: number;
  /** Tier of the next ball waiting in the drop cylinder. */
  nextTier: number;
}

/** Outcome of a merge simulation. */
export interface MergeResult {
  params: MergeParams;
  seed: string;
  durationSec: number;
  winnerTier: number;
  reachedFinalForm: boolean;
  snapshots: MergeSnapshot[];
  events: SimEvent[];
  stats: { merges: number; maxTier: number; finalBalls: number; spawned: number; storyBeats: number; planetAtSec: number | null };
}

/**
 * Runs one deterministic merge ladder.
 *
 * @param rawParams - Unvalidated parameters; parsed against the schema.
 * @param seed - Seed that fully determines drops and physics.
 * @param recordSnapshots - Disable during seed mining to save memory.
 */
export function simulateMerge(
  rawParams: Partial<MergeParams>,
  seed: string,
  recordSnapshots = true,
): MergeResult {
  const params = mergeParamsSchema.parse(rawParams);
  const rng = createRng(seed);
  const battleSec = Math.max(10, params.targetDurationSec - MERGE_INTRO_SEC - VICTORY_TAIL_SEC);
  const endSec = MERGE_INTRO_SEC + battleSec;
  const spawnUntilSec = endSec - 6;
  const balls: MergeBall[] = [];
  const events: SimEvent[] = [];
  const snapshots: MergeSnapshot[] = [];
  let nextId = 0;
  let merges = 0;
  let spawned = 0;
  let maxTier = 0;
  let nextSpawnSec = MERGE_INTRO_SEC;
  let nextTier = rng.chance(0.28) ? 1 : 0;
  let storyBeats = 0;
  let planetAtSec: number | null = null;
  const storySeen = new Set<string>();
  const story = (key: string, label: string, position?: Vec2): void => {
    if (storySeen.has(key)) return;
    storySeen.add(key);
    storyBeats += 1;
    events.push({ timeSec, type: "story", position, intensity: 0.9, label });
  };
  let timeSec = MERGE_INTRO_SEC;
  let finishedAtSec: number | null = null;

  const record = (): void => {
    if (!recordSnapshots) return;
    const flat = new Float32Array(balls.length * 4);
    const counts = MERGE_TIERS.map(() => 0);
    balls.forEach((ball, index) => {
      flat[index * 4] = ball.position.x;
      flat[index * 4 + 1] = ball.position.y;
      flat[index * 4 + 2] = mergeTierRadius(ball.tier);
      flat[index * 4 + 3] = ball.tier;
      counts[ball.tier] = (counts[ball.tier] ?? 0) + 1;
    });
    snapshots.push({ timeSec, balls: flat, counts, maxTier, merges, nextTier });
  };
  record();

  while (timeSec < endSec && finishedAtSec === null) {
    const dtSec = STEP_SEC / SUBSTEPS;
    for (let substep = 0; substep < SUBSTEPS; substep += 1) {
      timeSec += dtSec;

      if (timeSec >= nextSpawnSec && timeSec < spawnUntilSec) {
        nextSpawnSec += params.spawnIntervalSec;
        const tier = nextTier;
        nextTier = rng.chance(0.28) ? 1 : 0;
        balls.push({
          id: nextId++,
          tier,
          position: {
            x: MERGE_CONTAINER.x + rng.range(-26, 26),
            y: 86,
          },
          velocity: { x: rng.range(-36, 36), y: 90 },
          ageSec: 0,
        });
        spawned += 1;
      }

      for (const ball of balls) {
        ball.ageSec += dtSec;
        ball.velocity.y += GRAVITY * dtSec;
        const damping = 1 - 0.08 * dtSec;
        ball.velocity.x *= damping;
        ball.velocity.y *= damping;
        const speed = vectorLength(ball.velocity.x, ball.velocity.y);
        if (speed > 770) {
          ball.velocity.x *= 770 / speed;
          ball.velocity.y *= 770 / speed;
        }
        ball.position.x += ball.velocity.x * dtSec;
        ball.position.y += ball.velocity.y * dtSec;

        const radius = mergeTierRadius(ball.tier);
        if (ball.position.y < 205 && Math.abs(ball.position.x - MERGE_CONTAINER.x) < 78) {
          const chuteHalf = Math.max(8, 58 - radius);
          ball.position.x =
            MERGE_CONTAINER.x +
            clamp(ball.position.x - MERGE_CONTAINER.x, -chuteHalf, chuteHalf);
        }
        const dx = ball.position.x - MERGE_CONTAINER.x;
        const dy = ball.position.y - MERGE_CONTAINER.y;
        const distance = vectorLength(dx, dy);
        const maxDistance = MERGE_CONTAINER.radius - radius;
        if (distance > maxDistance && distance > 0) {
          const nx = dx / distance;
          const ny = dy / distance;
          ball.position.x = MERGE_CONTAINER.x + nx * maxDistance;
          ball.position.y = MERGE_CONTAINER.y + ny * maxDistance;
          const normalVelocity = ball.velocity.x * nx + ball.velocity.y * ny;
          if (normalVelocity > 0) {
            ball.velocity.x -= (1 + 0.9) * normalVelocity * nx;
            ball.velocity.y -= (1 + 0.9) * normalVelocity * ny;
            ball.velocity.x *= 0.985;
            ball.velocity.y *= 0.985;
            if (normalVelocity > 260) {
              events.push({
                timeSec,
                type: "collide",
                position: { ...ball.position },
                intensity: clamp(normalVelocity / 560, 0, 1),
              });
            }
          }
        }
      }

      // Same-tier contact merges first, strongest overlap first, each ball
      // merging at most once per substep.
      const mergePairs: Array<{ i: number; j: number; overlap: number }> = [];
      for (let i = 0; i < balls.length; i += 1) {
        for (let j = i + 1; j < balls.length; j += 1) {
          const a = balls[i];
          const b = balls[j];
          if (!a || !b || a.tier !== b.tier || a.tier >= MERGE_TIERS.length - 1) continue;
          if (a.ageSec < 0.3 || b.ageSec < 0.3) continue;
          const distance = vectorLength(b.position.x - a.position.x, b.position.y - a.position.y);
          const overlap = mergeTierRadius(a.tier) * 2 - distance;
          if (overlap > 2) mergePairs.push({ i, j, overlap });
        }
      }
      mergePairs.sort((x, y) => y.overlap - x.overlap);
      const consumed = new Set<number>();
      const created: MergeBall[] = [];
      for (const pair of mergePairs) {
        if (consumed.has(pair.i) || consumed.has(pair.j)) continue;
        const a = balls[pair.i];
        const b = balls[pair.j];
        if (!a || !b) continue;
        consumed.add(pair.i);
        consumed.add(pair.j);
        const tier = a.tier + 1;
        const position = {
          x: (a.position.x + b.position.x) / 2,
          y: (a.position.y + b.position.y) / 2,
        };
        created.push({
          id: nextId++,
          tier,
          position,
          velocity: {
            x: (a.velocity.x + b.velocity.x) / 2,
            y: (a.velocity.y + b.velocity.y) / 2 - 165,
          },
          ageSec: 0,
        });
        merges += 1;
        maxTier = Math.max(maxTier, tier);
        events.push({
          timeSec,
          type: "merge",
          position,
          intensity: tier / (MERGE_TIERS.length - 1),
          label: tier >= 3 ? `${MERGE_TIERS[tier]?.label.toUpperCase()}!` : undefined,
        });
        if (tier === 5) story("empire", "EMPIRE ENTERS THE CHAT", position);
        if (tier >= MERGE_TIERS.length - 1) {
          finishedAtSec = timeSec;
          planetAtSec = timeSec;
          story("planet", "IT ACTUALLY HAPPENED?!", position);
        }
      }
      if (consumed.size > 0) {
        const remaining = balls.filter((_, index) => !consumed.has(index));
        balls.length = 0;
        balls.push(...remaining, ...created);
      }

      const empireCount = balls.filter((ball) => ball.tier === 5).length;
      if (empireCount >= 2) {
        story("two-empires", "TWO EMPIRES. ONE PLANET.", {
          x: MERGE_CONTAINER.x,
          y: MERGE_CONTAINER.y,
        });
      }

      // Elastic resolution for everything that did not merge, mass by area.
      for (let i = 0; i < balls.length; i += 1) {
        for (let j = i + 1; j < balls.length; j += 1) {
          const a = balls[i];
          const b = balls[j];
          if (!a || !b) continue;
          const radiusA = mergeTierRadius(a.tier);
          const radiusB = mergeTierRadius(b.tier);
          let dx = b.position.x - a.position.x;
          let dy = b.position.y - a.position.y;
          let distance = vectorLength(dx, dy);
          if (distance >= radiusA + radiusB) continue;
          if (distance === 0) {
            dx = 1;
            dy = 0;
            distance = 1;
          }
          const nx = dx / distance;
          const ny = dy / distance;
          const massA = radiusA * radiusA;
          const massB = radiusB * radiusB;
          const overlap = radiusA + radiusB - distance;
          const totalMass = massA + massB;
          a.position.x -= nx * overlap * (massB / totalMass);
          a.position.y -= ny * overlap * (massB / totalMass);
          b.position.x += nx * overlap * (massA / totalMass);
          b.position.y += ny * overlap * (massA / totalMass);
          const relativeNormal =
            (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny;
          if (relativeNormal >= 0) continue;
          const impulse = (-(1 + 0.86) * relativeNormal) / (1 / massA + 1 / massB);
          a.velocity.x -= (impulse / massA) * nx;
          a.velocity.y -= (impulse / massA) * ny;
          b.velocity.x += (impulse / massB) * nx;
          b.velocity.y += (impulse / massB) * ny;
          if (-relativeNormal > 300) {
            events.push({
              timeSec,
              type: "collide",
              position: {
                x: (a.position.x + b.position.x) / 2,
                y: (a.position.y + b.position.y) / 2,
              },
              intensity: clamp(-relativeNormal / 620, 0, 1),
            });
          }
        }
      }
    }
    record();
  }

  const battleEndSec = finishedAtSec ?? endSec;
  const reachedFinalForm = maxTier >= MERGE_TIERS.length - 1;
  events.push({
    timeSec: battleEndSec,
    type: "victory",
    intensity: 1,
    label: reachedFinalForm
      ? "FINAL FORM!"
      : `${MERGE_TIERS[maxTier]?.label.toUpperCase()} REACHED`,
  });

  return {
    params,
    seed,
    durationSec: battleEndSec + VICTORY_TAIL_SEC,
    winnerTier: maxTier,
    reachedFinalForm,
    snapshots,
    events,
    stats: { merges, maxTier, finalBalls: balls.length, spawned, storyBeats, planetAtSec },
  };
}

/** Scores a merge run: higher tier and more merges win, near target duration. */
export function scoreMergeResult(result: MergeResult): number {
  return (
    result.stats.maxTier * 30 +
    result.stats.merges * 1.5 -
    Math.abs(result.durationSec - result.params.targetDurationSec) * 1.5 +
    (result.reachedFinalForm ? 40 : 0) +
    result.stats.storyBeats * 9 +
    (result.stats.planetAtSec !== null
      ? Math.max(0, 24 - Math.abs(result.stats.planetAtSec - result.params.targetDurationSec * 0.88))
      : 0)
  );
}

/** Summary of one mined merge seed, without snapshots. */
export interface MinedMergeSeed {
  seed: string;
  score: number;
  durationSec: number;
  maxTier: number;
  merges: number;
  reachedFinalForm: boolean;
}

/** Simulates many merge seeds cheaply and ranks them. */
export function mineMergeSeeds(
  params: Partial<MergeParams>,
  seedPrefix: string,
  candidates: number,
): MinedMergeSeed[] {
  const mined: MinedMergeSeed[] = [];
  for (let index = 0; index < candidates; index += 1) {
    const seed = `${seedPrefix}-${index}`;
    const result = simulateMerge(params, seed, false);
    mined.push({
      seed,
      score: scoreMergeResult(result),
      durationSec: result.durationSec,
      maxTier: result.stats.maxTier,
      merges: result.stats.merges,
      reachedFinalForm: result.reachedFinalForm,
    });
  }
  return mined.sort((a, b) => b.score - a.score);
}

/** Builds publishable metadata for a finished merge run under a given skin. */
export function describeMerge(
  skin: Skin,
  result: MergeResult,
): { title: string; description: string; hashtags: string[] } {
  const tier = MERGE_TIERS[result.winnerTier]?.label ?? "Planet";
  return {
    title: `MERGE TO PLANET? ${MERGE_TIERS.map((entry) => entry.glyph).join("→")}`,
    description: `Same balls merge and evolve. This run reached ${tier} in ${Math.round(result.durationSec)}s. ${skin.copy.commentPrompt}.`,
    hashtags: ["#satisfying", "#merge", "#simulation", "#shorts"],
  };
}
