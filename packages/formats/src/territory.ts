import { clamp, createRng, deterministicSinCos, vectorLength, type SimEvent, type Vec2 } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/**
 * Parameters of the territory paint battle: two balls bounce around a grid
 * painting every cell they cross, power-ups temporarily change speed and
 * paint radius, and the side owning more cells at the buzzer wins.
 */
export const territoryParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
  cols: z.number().int().min(8).max(40).default(24),
  rows: z.number().int().min(8).max(48).default(32),
});

/** Validated territory parameters. */
export type TerritoryParams = z.infer<typeof territoryParamsSchema>;

/** Arena size in simulation units; rendering scales it to the frame. */
export const TERRITORY_ARENA = { width: 920, height: 1180 };

/** Opening hold before the balls launch. */
export const TERRITORY_INTRO_SEC = 1.4;

/** Ball radius in arena units. */
export const TERRITORY_BALL_RADIUS = 34;

/** Power-up kinds that can appear on the grid. */
export const TERRITORY_POWER_UPS = [
  { id: "speed", label: "SPEED!", glyph: "⚡" },
  { id: "splash", label: "SPLASH!", glyph: "💦" },
  { id: "bomb", label: "PAINT BOMB!", glyph: "💣" },
] as const;

const STEP_SEC = 1 / 30;
const SUBSTEPS = 2;
const VICTORY_TAIL_SEC = 2.5;
const BASE_SPEED = 402;
const BASE_PAINT_RADIUS = 66;

interface TerritoryBall {
  factionIndex: number;
  position: Vec2;
  velocity: Vec2;
  speedUntilSec: number;
  splashUntilSec: number;
}

/** One recorded territory instant, ready for rendering. */
export interface TerritorySnapshot {
  timeSec: number;
  /** Flat [x, y, paintRadius] triples, one per ball. */
  balls: Float32Array;
  /** Cell owners: 0 = faction 0, 1 = faction 1. Row-major. */
  grid: Uint8Array;
  percents: [number, number];
  powerUp: { x: number; y: number; typeIndex: number } | null;
}

/** Outcome of a territory simulation. */
export interface TerritoryResult {
  params: TerritoryParams;
  seed: string;
  durationSec: number;
  winnerFactionIndex: number;
  snapshots: TerritorySnapshot[];
  events: SimEvent[];
  stats: {
    finalPercents: [number, number];
    leadChanges: number;
    powerUpsCollected: number;
    closestMarginPercent: number;
    storyBeats: number;
    lateLeadChanges: number;
  };
}

/**
 * Runs one deterministic territory paint battle.
 *
 * @param rawParams - Unvalidated parameters; parsed against the schema.
 * @param seed - Seed that fully determines launches and power-ups.
 * @param recordSnapshots - Disable during seed mining to save memory.
 */
export function simulateTerritory(
  rawParams: Partial<TerritoryParams>,
  seed: string,
  recordSnapshots = true,
): TerritoryResult {
  const params = territoryParamsSchema.parse(rawParams);
  const rng = createRng(seed);
  const battleSec = Math.max(10, params.targetDurationSec - TERRITORY_INTRO_SEC - VICTORY_TAIL_SEC);
  const endSec = TERRITORY_INTRO_SEC + battleSec;
  const cellWidth = TERRITORY_ARENA.width / params.cols;
  const cellHeight = TERRITORY_ARENA.height / params.rows;
  const grid = new Uint8Array(params.cols * params.rows);
  for (let row = 0; row < params.rows; row += 1) {
    for (let col = 0; col < params.cols; col += 1) {
      grid[row * params.cols + col] = col < params.cols / 2 ? 0 : 1;
    }
  }

  const launch = (factionIndex: number): TerritoryBall => {
    const angle = rng.range(0, Math.PI * 2);
    const heading = deterministicSinCos(angle);
    return {
      factionIndex,
      position: {
        x: TERRITORY_ARENA.width * (factionIndex === 0 ? 0.25 : 0.75),
        y: TERRITORY_ARENA.height * (factionIndex === 0 ? 0.3 : 0.7),
      },
      velocity: { x: heading.cos * BASE_SPEED, y: heading.sin * BASE_SPEED },
      speedUntilSec: 0,
      splashUntilSec: 0,
    };
  };
  const balls = [launch(0), launch(1)];
  const events: SimEvent[] = [];
  const snapshots: TerritorySnapshot[] = [];
  let timeSec = TERRITORY_INTRO_SEC;
  let powerUp: TerritorySnapshot["powerUp"] = null;
  let nextPowerUpSec = TERRITORY_INTRO_SEC + 7;
  let powerUpsCollected = 0;
  let leadChanges = 0;
  let leader = -1;
  let closestMarginPercent = 100;
  const milestoneAt = [0.3, 0.55, 0.8].map((fraction) => TERRITORY_INTRO_SEC + battleSec * fraction);
  let nextMilestone = 0;
  let storyBeats = 0;
  let lateLeadChanges = 0;
  const storySeen = new Set<string>();
  const story = (key: string, label: string, position?: Vec2): void => {
    if (storySeen.has(key)) return;
    storySeen.add(key);
    storyBeats += 1;
    events.push({ timeSec, type: "story", position, intensity: 0.9, label });
  };

  const percents = (): [number, number] => {
    let owned0 = 0;
    for (const cell of grid) if (cell === 0) owned0 += 1;
    const percent0 = (owned0 / grid.length) * 100;
    return [percent0, 100 - percent0];
  };

  const paintDisc = (center: Vec2, radius: number, factionIndex: number): void => {
    const minCol = clamp(Math.floor((center.x - radius) / cellWidth), 0, params.cols - 1);
    const maxCol = clamp(Math.floor((center.x + radius) / cellWidth), 0, params.cols - 1);
    const minRow = clamp(Math.floor((center.y - radius) / cellHeight), 0, params.rows - 1);
    const maxRow = clamp(Math.floor((center.y + radius) / cellHeight), 0, params.rows - 1);
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        const cx = (col + 0.5) * cellWidth;
        const cy = (row + 0.5) * cellHeight;
        if (vectorLength(cx - center.x, cy - center.y) <= radius) {
          grid[row * params.cols + col] = factionIndex;
        }
      }
    }
  };

  const record = (): void => {
    if (!recordSnapshots) return;
    const flat = new Float32Array(balls.length * 3);
    balls.forEach((ball, index) => {
      flat[index * 3] = ball.position.x;
      flat[index * 3 + 1] = ball.position.y;
      flat[index * 3 + 2] = timeSec < ball.splashUntilSec ? 118 : BASE_PAINT_RADIUS;
    });
    snapshots.push({
      timeSec,
      balls: flat,
      grid: Uint8Array.from(grid),
      percents: percents(),
      powerUp: powerUp ? { ...powerUp } : null,
    });
  };
  record();

  while (timeSec < endSec) {
    const dtSec = STEP_SEC / SUBSTEPS;
    for (let substep = 0; substep < SUBSTEPS; substep += 1) {
      timeSec += dtSec;

      if (!powerUp && timeSec >= nextPowerUpSec && timeSec < endSec - 5) {
        powerUp = {
          x: rng.range(110, TERRITORY_ARENA.width - 110),
          y: rng.range(110, TERRITORY_ARENA.height - 110),
          typeIndex: rng.int(0, TERRITORY_POWER_UPS.length - 1),
        };
      }

      for (const ball of balls) {
        const targetSpeed = timeSec < ball.speedUntilSec ? BASE_SPEED * 1.65 : BASE_SPEED;
        const currentSpeed = vectorLength(ball.velocity.x, ball.velocity.y) || targetSpeed;
        const relaxed = currentSpeed + (targetSpeed - currentSpeed) * Math.min(1, dtSec * 1.4);
        const turn = deterministicSinCos(rng.range(-0.22, 0.22) * dtSec);
        const scale = relaxed / currentSpeed;
        const vx = ball.velocity.x * scale;
        const vy = ball.velocity.y * scale;
        ball.velocity.x = vx * turn.cos - vy * turn.sin;
        ball.velocity.y = vx * turn.sin + vy * turn.cos;
        ball.position.x += ball.velocity.x * dtSec;
        ball.position.y += ball.velocity.y * dtSec;

        if (
          ball.position.x < TERRITORY_BALL_RADIUS ||
          ball.position.x > TERRITORY_ARENA.width - TERRITORY_BALL_RADIUS
        ) {
          ball.velocity.x *= -0.96;
          ball.position.x = clamp(
            ball.position.x,
            TERRITORY_BALL_RADIUS,
            TERRITORY_ARENA.width - TERRITORY_BALL_RADIUS,
          );
        }
        if (
          ball.position.y < TERRITORY_BALL_RADIUS ||
          ball.position.y > TERRITORY_ARENA.height - TERRITORY_BALL_RADIUS
        ) {
          ball.velocity.y *= -0.96;
          ball.position.y = clamp(
            ball.position.y,
            TERRITORY_BALL_RADIUS,
            TERRITORY_ARENA.height - TERRITORY_BALL_RADIUS,
          );
        }

        paintDisc(
          ball.position,
          timeSec < ball.splashUntilSec ? 118 : BASE_PAINT_RADIUS,
          ball.factionIndex,
        );

        if (
          powerUp &&
          vectorLength(powerUp.x - ball.position.x, powerUp.y - ball.position.y) <
            TERRITORY_BALL_RADIUS + 26
        ) {
          const kind = TERRITORY_POWER_UPS[powerUp.typeIndex];
          const currentPercents = percents();
          if ((currentPercents[ball.factionIndex] ?? 50) < 47) {
            story("comeback-power", "COMEBACK POWER-UP!", { x: powerUp.x, y: powerUp.y });
          }
          if (kind?.id === "speed") ball.speedUntilSec = timeSec + 5;
          if (kind?.id === "splash") ball.splashUntilSec = timeSec + 6;
          if (kind?.id === "bomb") paintDisc(ball.position, 178, ball.factionIndex);
          events.push({
            timeSec,
            type: "power-up",
            factionIndex: ball.factionIndex,
            position: { x: powerUp.x, y: powerUp.y },
            intensity: 0.85,
            label: kind?.label,
          });
          powerUpsCollected += 1;
          powerUp = null;
          nextPowerUpSec = timeSec + rng.range(6.5, 9);
        }
      }

      const [a, b] = balls;
      if (a && b) {
        let dx = b.position.x - a.position.x;
        let dy = b.position.y - a.position.y;
        let distance = vectorLength(dx, dy);
        if (distance < TERRITORY_BALL_RADIUS * 2) {
          if (distance === 0) {
            dx = 1;
            dy = 0;
            distance = 1;
          }
          const nx = dx / distance;
          const ny = dy / distance;
          const overlap = TERRITORY_BALL_RADIUS * 2 - distance;
          a.position.x -= (nx * overlap) / 2;
          a.position.y -= (ny * overlap) / 2;
          b.position.x += (nx * overlap) / 2;
          b.position.y += (ny * overlap) / 2;
          const relativeNormal =
            (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny;
          if (relativeNormal < 0) {
            const impulse = (-(1 + 0.96) * relativeNormal) / 2;
            a.velocity.x -= impulse * nx;
            a.velocity.y -= impulse * ny;
            b.velocity.x += impulse * nx;
            b.velocity.y += impulse * ny;
            if (-relativeNormal > 320) {
              events.push({
                timeSec,
                type: "collide",
                position: {
                  x: (a.position.x + b.position.x) / 2,
                  y: (a.position.y + b.position.y) / 2,
                },
                intensity: clamp(-relativeNormal / 700, 0, 1),
              });
            }
          }
        }
      }
    }

    const [percent0, percent1] = percents();
    const currentLeader = percent0 === percent1 ? leader : percent0 > percent1 ? 0 : 1;
    if (leader !== -1 && currentLeader !== leader) {
      leadChanges += 1;
      if (timeSec > TERRITORY_INTRO_SEC + battleSec * 0.62) {
        lateLeadChanges += 1;
        story(`plot-twist-${Math.min(2, lateLeadChanges)}`, "PLOT TWIST!", {
          x: TERRITORY_ARENA.width / 2,
          y: TERRITORY_ARENA.height / 2,
        });
      }
    }
    if (
      timeSec > TERRITORY_INTRO_SEC + battleSec * 0.82 &&
      Math.abs(percent0 - percent1) < 3
    ) {
      story("photo-finish", "PHOTO FINISH?!", {
        x: TERRITORY_ARENA.width / 2,
        y: TERRITORY_ARENA.height / 2,
      });
    }
    leader = currentLeader;
    if (timeSec > TERRITORY_INTRO_SEC + battleSec * 0.5) {
      closestMarginPercent = Math.min(closestMarginPercent, Math.abs(percent0 - percent1));
    }
    if (nextMilestone < milestoneAt.length && timeSec >= (milestoneAt[nextMilestone] ?? Infinity)) {
      nextMilestone += 1;
      events.push({
        timeSec,
        type: "milestone",
        factionIndex: leader >= 0 ? leader : 0,
        intensity: 0.65,
        label: `${Math.round(Math.max(percent0, percent1))}% TERRITORY`,
      });
    }
    record();
  }

  const finalPercents = percents();
  const winner = finalPercents[0] >= finalPercents[1] ? 0 : 1;
  events.push({
    timeSec: endSec,
    type: "victory",
    factionIndex: winner,
    intensity: 1,
    label: `${Math.round(finalPercents[winner] ?? 0)}% WINS!`,
  });

  return {
    params,
    seed,
    durationSec: endSec + VICTORY_TAIL_SEC,
    winnerFactionIndex: winner,
    snapshots,
    events,
    stats: {
      finalPercents,
      leadChanges,
      powerUpsCollected,
      closestMarginPercent,
      storyBeats,
      lateLeadChanges,
    },
  };
}

/** Scores a territory battle: close finish, lead changes and power-up drama. */
export function scoreTerritoryResult(result: TerritoryResult): number {
  const margin = Math.abs(result.stats.finalPercents[0] - result.stats.finalPercents[1]);
  return (
    -margin * 1.6 +
    Math.min(result.stats.leadChanges, 14) * 2.2 +
    result.stats.powerUpsCollected * 3 +
    result.stats.storyBeats * 8 +
    result.stats.lateLeadChanges * 5 -
    Math.abs(result.durationSec - result.params.targetDurationSec)
  );
}

/** Summary of one mined territory seed, without snapshots. */
export interface MinedTerritorySeed {
  seed: string;
  score: number;
  durationSec: number;
  winnerFactionIndex: number;
  finalPercents: [number, number];
  leadChanges: number;
  powerUpsCollected: number;
}

/** Simulates many territory seeds cheaply and ranks them. */
export function mineTerritorySeeds(
  params: Partial<TerritoryParams>,
  seedPrefix: string,
  candidates: number,
): MinedTerritorySeed[] {
  const mined: MinedTerritorySeed[] = [];
  for (let index = 0; index < candidates; index += 1) {
    const seed = `${seedPrefix}-${index}`;
    const result = simulateTerritory(params, seed, false);
    mined.push({
      seed,
      score: scoreTerritoryResult(result),
      durationSec: result.durationSec,
      winnerFactionIndex: result.winnerFactionIndex,
      finalPercents: result.stats.finalPercents,
      leadChanges: result.stats.leadChanges,
      powerUpsCollected: result.stats.powerUpsCollected,
    });
  }
  return mined.sort((a, b) => b.score - a.score);
}

/** Builds publishable metadata for a finished territory battle. */
export function describeTerritory(
  skin: Skin,
  result: TerritoryResult,
): { title: string; description: string; hashtags: string[] } {
  const a = skin.factions[0];
  const b = skin.factions[1];
  const winner = skin.factions[result.winnerFactionIndex]?.label ?? "Someone";
  return {
    title: `TERRITORY WAR ${a?.glyph ?? ""} vs ${b?.glyph ?? ""}`,
    description: `${skin.copy.commentPrompt}. ${winner} paints ${Math.round(result.stats.finalPercents[result.winnerFactionIndex] ?? 0)}% of the arena.`,
    hashtags: ["#satisfying", "#territory", "#simulation", "#shorts"],
  };
}
