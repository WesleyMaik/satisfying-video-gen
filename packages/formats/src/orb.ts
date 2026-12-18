import { clamp, createRng, deterministicSinCos, vectorLength, type SimEvent, type Vec2 } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/**
 * Parameters of the orb arena elimination: eight large orbs bounce inside a
 * neon circle, hard collisions deal damage and score points, eliminations
 * are announced, and the arena slowly shrinks until one orb remains.
 */
export const orbParamsSchema = z.object({
  skinId: z.string().default("world-leaders"),
  orbCount: z.number().int().min(4).max(12).default(8),
  targetDurationSec: z.number().positive().default(60),
  maxDurationSec: z.number().positive().default(80),
});

/** Validated orb arena parameters. */
export type OrbParams = z.infer<typeof orbParamsSchema>;

/** Arena size in simulation units; rendering scales it to the frame. */
export const ORB_ARENA = { width: 920, height: 1180 };

/** Circular arena center and starting radius, in arena coordinates. */
export const ORB_CONTAINER = { x: 460, y: 590, radius: 430 };

/** Opening hold before the orbs launch. */
export const ORB_INTRO_SEC = 1.4;

/** Orb radius in arena units. */
export const ORB_RADIUS = 52;

const STEP_SEC = 1 / 30;
const SUBSTEPS = 2;
const VICTORY_TAIL_SEC = 2.5;

/** Neon identities for orbs; letters keep scoreboards readable at a glance. */
export const ORB_IDENTITIES = [
  { label: "A", color: "#3a86ff" },
  { label: "B", color: "#ef476f" },
  { label: "C", color: "#06d6a0" },
  { label: "D", color: "#ffd166" },
  { label: "E", color: "#b388ff" },
  { label: "F", color: "#ff7a18" },
  { label: "G", color: "#38b6ff" },
  { label: "H", color: "#f5f0e1" },
  { label: "I", color: "#80ed99" },
  { label: "J", color: "#ff70d9" },
  { label: "K", color: "#8be9fd" },
  { label: "L", color: "#ffe45e" },
] as const;

interface Orb {
  index: number;
  position: Vec2;
  velocity: Vec2;
  health: number;
  score: number;
  alive: boolean;
  nextMilestone: number;
}

/** One recorded orb arena instant, ready for rendering. */
export interface OrbSnapshot {
  timeSec: number;
  /** Flat [x, y, health, score, alive] quintuples, one per orb. */
  orbs: Float32Array;
  arenaRadius: number;
  aliveCount: number;
}

/** Outcome of an orb arena simulation. */
export interface OrbResult {
  params: OrbParams;
  seed: string;
  durationSec: number;
  winnerIndex: number | null;
  snapshots: OrbSnapshot[];
  events: SimEvent[];
  stats: {
    eliminations: number;
    firstEliminationSec: number | null;
    winnerScore: number;
    storyBeats: number;
    winnerHealthPercent: number;
    finalHealth: number[];
    finalScores: number[];
  };
}

/**
 * Runs one deterministic orb arena battle.
 *
 * @param rawParams - Unvalidated parameters; parsed against the schema.
 * @param seed - Seed that fully determines launches and steering.
 * @param recordSnapshots - Disable during seed mining to save memory.
 */
export function simulateOrb(
  rawParams: Partial<OrbParams>,
  seed: string,
  recordSnapshots = true,
): OrbResult {
  const params = orbParamsSchema.parse(rawParams);
  const rng = createRng(seed);
  const orbs: Orb[] = [];
  for (let index = 0; index < params.orbCount; index += 1) {
    const angle = (index / params.orbCount) * Math.PI * 2 + rng.range(-0.12, 0.12);
    const radial = deterministicSinCos(angle);
    const tangent = deterministicSinCos(angle + Math.PI / 2);
    const direction = rng.chance(0.5) ? 1 : -1;
    const speed = rng.range(360, 475);
    const radialSpeed = rng.range(-205, 72);
    orbs.push({
      index,
      position: {
        x: ORB_CONTAINER.x + radial.cos * 255,
        y: ORB_CONTAINER.y + radial.sin * 255,
      },
      velocity: {
        x: tangent.cos * speed * direction + radial.cos * radialSpeed,
        y: tangent.sin * speed * direction + radial.sin * radialSpeed,
      },
      health: 340,
      score: 0,
      alive: true,
      nextMilestone: 50,
    });
  }

  const events: SimEvent[] = [];
  const snapshots: OrbSnapshot[] = [];
  const pairCooldownUntil = new Map<string, number>();
  let timeSec = ORB_INTRO_SEC;
  let eliminations = 0;
  let firstEliminationSec: number | null = null;
  let winner: number | null = null;
  let storyBeats = 0;
  const storySeen = new Set<string>();
  const story = (key: string, label: string, position?: Vec2): void => {
    if (storySeen.has(key)) return;
    storySeen.add(key);
    storyBeats += 1;
    events.push({ timeSec, type: "story", position, intensity: 0.9, label });
  };

  const arenaRadiusAt = (atSec: number): number => {
    const elapsed = atSec - ORB_INTRO_SEC;
    const shrinkStart = Math.max(20, params.targetDurationSec * 0.62);
    if (elapsed < shrinkStart) return ORB_CONTAINER.radius;
    return Math.max(235, ORB_CONTAINER.radius - (elapsed - shrinkStart) * 8.5);
  };

  const record = (): void => {
    if (!recordSnapshots) return;
    const flat = new Float32Array(orbs.length * 5);
    orbs.forEach((orb, index) => {
      flat[index * 5] = orb.position.x;
      flat[index * 5 + 1] = orb.position.y;
      flat[index * 5 + 2] = Math.max(0, (orb.health / 340) * 100);
      flat[index * 5 + 3] = orb.score;
      flat[index * 5 + 4] = orb.alive ? 1 : 0;
    });
    snapshots.push({
      timeSec,
      orbs: flat,
      arenaRadius: arenaRadiusAt(timeSec),
      aliveCount: orbs.filter((orb) => orb.alive).length,
    });
  };
  record();

  while (timeSec < ORB_INTRO_SEC + params.maxDurationSec) {
    const dtSec = STEP_SEC / SUBSTEPS;
    for (let substep = 0; substep < SUBSTEPS; substep += 1) {
      timeSec += dtSec;
      const elapsed = timeSec - ORB_INTRO_SEC;
      const targetSpeed = Math.min(522, 366 + elapsed * 2.5);
      const arenaRadius = arenaRadiusAt(timeSec);
      if (elapsed > Math.max(20, params.targetDurationSec * 0.62)) {
        story("shrink", "ARENA SHRINKING!", { x: ORB_CONTAINER.x, y: ORB_CONTAINER.y });
      }

      for (const orb of orbs) {
        if (!orb.alive) continue;
        const currentSpeed = vectorLength(orb.velocity.x, orb.velocity.y) || targetSpeed;
        const relaxed = currentSpeed + (targetSpeed - currentSpeed) * Math.min(1, dtSec * 0.5);
        const turn = deterministicSinCos(rng.range(-0.66, 0.66) * dtSec);
        const scale = relaxed / currentSpeed;
        const vx = orb.velocity.x * scale;
        const vy = orb.velocity.y * scale;
        orb.velocity.x = vx * turn.cos - vy * turn.sin;
        orb.velocity.y = vx * turn.sin + vy * turn.cos;
        orb.position.x += orb.velocity.x * dtSec;
        orb.position.y += orb.velocity.y * dtSec;

        const dx = orb.position.x - ORB_CONTAINER.x;
        const dy = orb.position.y - ORB_CONTAINER.y;
        const distance = vectorLength(dx, dy);
        const maxDistance = arenaRadius - ORB_RADIUS;
        if (distance > maxDistance && distance > 0) {
          const nx = dx / distance;
          const ny = dy / distance;
          orb.position.x = ORB_CONTAINER.x + nx * maxDistance;
          orb.position.y = ORB_CONTAINER.y + ny * maxDistance;
          const normalVelocity = orb.velocity.x * nx + orb.velocity.y * ny;
          if (normalVelocity > 0) {
            orb.velocity.x -= (1 + 0.94) * normalVelocity * nx;
            orb.velocity.y -= (1 + 0.94) * normalVelocity * ny;
          }
        }
      }

      for (let i = 0; i < orbs.length; i += 1) {
        for (let j = i + 1; j < orbs.length; j += 1) {
          const a = orbs[i];
          const b = orbs[j];
          if (!a || !b || !a.alive || !b.alive) continue;
          let dx = b.position.x - a.position.x;
          let dy = b.position.y - a.position.y;
          let distance = vectorLength(dx, dy);
          if (distance >= ORB_RADIUS * 2) continue;
          if (distance === 0) {
            dx = 1;
            dy = 0;
            distance = 1;
          }
          const nx = dx / distance;
          const ny = dy / distance;
          const overlap = ORB_RADIUS * 2 - distance;
          a.position.x -= (nx * overlap) / 2;
          a.position.y -= (ny * overlap) / 2;
          b.position.x += (nx * overlap) / 2;
          b.position.y += (ny * overlap) / 2;
          const relativeNormal =
            (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny;
          if (relativeNormal >= 0) continue;
          const impulse = (-(1 + 0.96) * relativeNormal) / 2;
          a.velocity.x -= impulse * nx;
          a.velocity.y -= impulse * ny;
          b.velocity.x += impulse * nx;
          b.velocity.y += impulse * ny;

          const impact = -relativeNormal;
          const position = {
            x: (a.position.x + b.position.x) / 2,
            y: (a.position.y + b.position.y) / 2,
          };
          if (impact > 240) {
            events.push({
              timeSec,
              type: "collide",
              position,
              intensity: clamp(impact / 720, 0, 1),
            });
          }
          const pairKey = `${i}-${j}`;
          if (impact < 150 || timeSec < (pairCooldownUntil.get(pairKey) ?? -Infinity)) continue;
          pairCooldownUntil.set(pairKey, timeSec + 0.6);
          const damage = clamp((impact - 115) / 21, 2, 12) * (1 + Math.max(0, elapsed - 35) * 0.04);
          for (const [attacker, defender] of [
            [a, b],
            [b, a],
          ] as const) {
            defender.health -= damage;
            attacker.score += Math.round(damage);
            events.push({
              timeSec,
              type: "collide",
              factionIndex: attacker.index,
              targetFactionIndex: defender.index,
              position: { ...defender.position },
              intensity: clamp(damage / 14, 0, 1),
              label: `-${Math.round(damage)}`,
              value: damage,
            });
            if (
              defender.health > 0 &&
              defender.health < 64 &&
              orbs.filter((orb) => orb.alive).length > 2
            ) {
              story(
                `low-${defender.index}`,
                `${ORB_IDENTITIES[defender.index]?.label} IS ONE HIT FROM OUT`,
                { ...defender.position },
              );
            }
            if (attacker.score >= attacker.nextMilestone) {
              attacker.nextMilestone += 50;
              events.push({
                timeSec,
                type: "milestone",
                factionIndex: attacker.index,
                position: { ...attacker.position },
                intensity: 0.7,
                label: `${ORB_IDENTITIES[attacker.index]?.label} ${attacker.score} PTS`,
              });
            }
          }
          if (a.health <= 0 && b.health <= 0) {
            const survivor = a.score >= b.score ? a : b;
            survivor.health = 1;
          }
          for (const orb of [a, b]) {
            if (orb.alive && orb.health <= 0) {
              orb.alive = false;
              orb.health = 0;
              eliminations += 1;
              firstEliminationSec ??= timeSec;
              events.push({
                timeSec,
                type: "eliminate-faction",
                targetFactionIndex: orb.index,
                position: { ...orb.position },
                intensity: 1,
                label: `${ORB_IDENTITIES[orb.index]?.label} OUT!`,
              });
            }
          }
        }
      }
    }

    record();
    const alive = orbs.filter((orb) => orb.alive);
    if (alive.length <= 1) {
      winner = alive[0]?.index ?? null;
      break;
    }
  }

  if (winner === null) {
    const ranked = [...orbs].sort(
      (a, b) => b.health + b.score * 0.35 - (a.health + a.score * 0.35),
    );
    winner = ranked[0]?.index ?? null;
  }
  if (winner !== null) {
    events.push({
      timeSec,
      type: "victory",
      factionIndex: winner,
      intensity: 1,
      label: `${ORB_IDENTITIES[winner]?.label} WINS!`,
    });
  }

  return {
    params,
    seed,
    durationSec: timeSec + VICTORY_TAIL_SEC,
    winnerIndex: winner,
    snapshots,
    events,
    stats: {
      eliminations,
      firstEliminationSec,
      winnerScore: winner !== null ? (orbs[winner]?.score ?? 0) : 0,
      storyBeats,
      winnerHealthPercent:
        winner !== null ? Math.max(0, ((orbs[winner]?.health ?? 0) / 340) * 100) : 0,
      finalHealth: orbs.map((orb) => Math.max(0, Math.round(orb.health))),
      finalScores: orbs.map((orb) => orb.score),
    },
  };
}

/** Scores an orb battle: decisive finish near target, late first elimination. */
export function scoreOrbResult(result: OrbResult): number {
  if (result.winnerIndex === null) return -1000;
  return (
    -Math.abs(result.durationSec - result.params.targetDurationSec) * 2 +
    Math.min(result.stats.firstEliminationSec ?? 0, 42) * 0.45 +
    result.stats.eliminations * 4 +
    result.stats.storyBeats * 7 +
    (result.stats.winnerHealthPercent < 25 ? 18 : 0)
  );
}

/** Summary of one mined orb seed, without snapshots. */
export interface MinedOrbSeed {
  seed: string;
  score: number;
  durationSec: number;
  winnerIndex: number | null;
  eliminations: number;
  firstEliminationSec: number | null;
}

/** Simulates many orb seeds cheaply and ranks them. */
export function mineOrbSeeds(
  params: Partial<OrbParams>,
  seedPrefix: string,
  candidates: number,
): MinedOrbSeed[] {
  const mined: MinedOrbSeed[] = [];
  for (let index = 0; index < candidates; index += 1) {
    const seed = `${seedPrefix}-${index}`;
    const result = simulateOrb(params, seed, false);
    mined.push({
      seed,
      score: scoreOrbResult(result),
      durationSec: result.durationSec,
      winnerIndex: result.winnerIndex,
      eliminations: result.stats.eliminations,
      firstEliminationSec: result.stats.firstEliminationSec,
    });
  }
  return mined.sort((a, b) => b.score - a.score);
}

/** Builds publishable metadata for a finished orb battle under a given skin. */
export function describeOrb(
  skin: Skin,
  result: OrbResult,
): { title: string; description: string; hashtags: string[] } {
  const winner =
    result.winnerIndex !== null
      ? (ORB_IDENTITIES[result.winnerIndex]?.label ?? "?")
      : "Nobody";
  return {
    title: `${result.params.orbCount} ORBS ENTER. ONE LEAVES.`,
    description: `${skin.copy.commentPrompt}. Orb ${winner} survives in ${Math.round(result.durationSec)}s.`,
    hashtags: ["#satisfying", "#orbarena", "#simulation", "#shorts"],
  };
}
