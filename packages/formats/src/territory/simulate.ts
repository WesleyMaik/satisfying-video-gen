import { createRng, deterministicSinCos, vectorLength, type Rng, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import { z } from "zod";
import type { SimulationResult } from "../contract";

export const territoryParamsSchema = z.object({
  speed: z.number().positive().default(780).meta({ title: "Ball speed" }),
  threshold: z.number().min(0.55).max(0.98).default(0.85).meta({ title: "Board share to win", description: "0.85 means 85% of the board." }),
  powerEverySec: z.number().positive().default(2.1).meta({ title: "Seconds between power-ups" }),
  maxSec: z.number().positive().default(48).meta({ title: "Time limit (seconds)" }),
});
export type TerritoryParams = z.infer<typeof territoryParamsSchema>;

export const BOARD = { x: 63, y: 340, columns: 18, rows: 24, cell: 53 };
export const BALL_RADIUS = 25;
const WIDTH = BOARD.columns * BOARD.cell;
const HEIGHT = BOARD.rows * BOARD.cell;
const STEP_SEC = 1 / 120;
const TAIL_SEC = 3;
const PICKUP_LIFE_SEC = 9;

export const POWERS = {
  nitro: { label: "NITRO", seconds: 5 },
  colossus: { label: "COLOSSUS", seconds: 6 },
  wrecking: { label: "WRECKING BALL", seconds: 2.6 },
  turret: { label: "TURRET", seconds: 4 },
  tidal: { label: "TIDAL WAVE", seconds: 2 },
  infiltrator: { label: "INFILTRATOR", seconds: 1.6 },
  blackhole: { label: "BLACK HOLE", seconds: 1.8 },
} as const;
export type Power = keyof typeof POWERS;
const POWER_IDS = Object.keys(POWERS) as Power[];

export interface Pickup {
  power: Power;
  cell: number;
  fromSec: number;
  toSec: number;
}
export interface ActivePower {
  power: Power;
  owner: number;
  fromSec: number;
  toSec: number;
  /** Center of area effects, in frame coordinates. */
  x: number;
  y: number;
}
export interface Shot {
  owner: number;
  fromSec: number;
  toSec: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TerritoryResult extends SimulationResult {
  /** x, y and radius per ball. */
  balls: Recording;
  shares: Recording;
  /** Ownership changes per cell, chronological. */
  history: Array<Array<{ timeSec: number; owner: number }>>;
  pickups: Pickup[];
  powers: ActivePower[];
  shots: Shot[];
  threshold: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  nextShotSec: number;
}

export const cellCenter = (cell: number) => ({
  x: BOARD.x + ((cell % BOARD.columns) + 0.5) * BOARD.cell,
  y: BOARD.y + (Math.floor(cell / BOARD.columns) + 0.5) * BOARD.cell,
});

function cellAt(x: number, y: number): number {
  const column = Math.min(BOARD.columns - 1, Math.max(0, Math.floor((x - BOARD.x) / BOARD.cell)));
  const row = Math.min(BOARD.rows - 1, Math.max(0, Math.floor((y - BOARD.y) / BOARD.cell)));
  return row * BOARD.columns + column;
}

/** Two balls live in their own color and conquer every rival cell they hit. */
export function simulateTerritory(params: TerritoryParams, seed: string): TerritoryResult {
  const rng = createRng(seed);
  const cells: number[] = Array.from({ length: BOARD.columns * BOARD.rows }, (_, cell) => (cell % BOARD.columns < BOARD.columns / 2 ? 0 : 1));
  const history = cells.map((owner) => [{ timeSec: -1, owner }]);
  const balls: Ball[] = [0, 1].map((owner) => {
    const heading = deterministicSinCos(rng.range(-0.9, 0.9) + (owner === 0 ? 0 : Math.PI));
    return {
      x: BOARD.x + WIDTH * (owner === 0 ? 0.22 : 0.78),
      y: BOARD.y + HEIGHT * rng.range(0.3, 0.7),
      vx: heading.cos * params.speed,
      vy: heading.sin * params.speed,
      nextShotSec: 0,
    };
  });
  const recording = new Recording(STEP_SEC);
  const shareRecording = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const pickups: Pickup[] = [];
  const powers: ActivePower[] = [];
  const shots: Shot[] = [];
  const owned = [cells.length / 2, cells.length / 2];
  let winner: number | null = null;
  let decidedSec = params.maxSec;
  let nextDropSec = 1.2;
  let leader = -1;
  let leadChanges = 0;
  const minimumShare = [0.5, 0.5];

  const flip = (cell: number, owner: number, timeSec: number, quiet = false): boolean => {
    if (cells[cell] === owner || winner !== null) return false;
    cells[cell] = owner;
    owned[owner] = (owned[owner] ?? 0) + 1;
    owned[1 - owner] = (owned[1 - owner] ?? 0) - 1;
    history[cell]?.push({ timeSec, owner });
    const { x, y } = cellCenter(cell);
    if (!quiet) events.push({ timeSec, type: "bounce", x, y, intensity: 0.55, actor: owner });
    return true;
  };
  const has = (owner: number, power: Power, timeSec: number): ActivePower | undefined =>
    powers.find((active) => active.owner === owner && active.power === power && active.fromSec <= timeSec && timeSec < active.toSec);

  const activate = (power: Power, owner: number, timeSec: number, ball: Ball): void => {
    const rival = cells.flatMap((holder, cell) => (holder === owner ? [] : [cell]));
    const target = power === "infiltrator" || power === "blackhole" ? cellCenter(rival[rng.int(0, rival.length - 1)] ?? 0) : ball;
    powers.push({ power, owner, fromSec: timeSec, toSec: timeSec + POWERS[power].seconds, x: target.x, y: target.y });
    events.push({ timeSec, type: "powerup", x: ball.x, y: ball.y, intensity: 0.9, actor: owner, label: POWERS[power].label });
  };

  const applyPowers = (timeSec: number): void => {
    for (const active of powers) {
      if (timeSec < active.fromSec || timeSec >= active.toSec) continue;
      const elapsed = timeSec - active.fromSec;
      const t = elapsed / (active.toSec - active.fromSec);
      const { owner } = active;
      const ball = balls[owner];
      if (!ball) continue;
      if (active.power === "tidal") {
        const row = Math.floor(t * BOARD.rows);
        const previous = Math.floor(((elapsed - STEP_SEC) / (active.toSec - active.fromSec)) * BOARD.rows);
        if (row !== previous) sweepRow(cells, row, owner, (cell) => flip(cell, owner, timeSec));
      } else if (active.power === "infiltrator" || active.power === "blackhole") {
        const reach = (active.power === "blackhole" ? 3.1 : 1.6) * BOARD.cell * Math.min(1, t * 1.4);
        cells.forEach((holder, cell) => {
          const center = cellCenter(cell);
          if (holder !== owner && vectorLength(center.x - active.x, center.y - active.y) < reach) flip(cell, owner, timeSec, cell % 2 === 0);
        });
      } else if (active.power === "turret" && timeSec >= ball.nextShotSec) {
        const target = nearestRival(cells, owner, ball, rng);
        if (target === undefined) continue;
        ball.nextShotSec = timeSec + 0.2;
        const center = cellCenter(target);
        const arrival = timeSec + vectorLength(center.x - ball.x, center.y - ball.y) / 2600;
        shots.push({ owner, fromSec: timeSec, toSec: arrival, x0: ball.x, y0: ball.y, x1: center.x, y1: center.y });
        events.push({ timeSec, type: "tick", x: ball.x, y: ball.y, intensity: 0.6, actor: owner });
      }
    }
    for (const shot of shots) {
      if (shot.toSec <= timeSec && shot.toSec > timeSec - STEP_SEC) flip(cellAt(shot.x1, shot.y1), shot.owner, timeSec);
    }
  };

  const move = (owner: number, ball: Ball, timeSec: number): void => {
    const boost = has(owner, "nitro", timeSec) ? 1.75 : 1;
    const pierce = has(owner, "wrecking", timeSec) !== undefined;
    const radius = has(owner, "colossus", timeSec) ? BALL_RADIUS * 2.3 : BALL_RADIUS;
    ball.x += ball.vx * boost * STEP_SEC;
    ball.y += ball.vy * boost * STEP_SEC;
    let reflectX = false;
    let reflectY = false;
    for (let i = 0; i < 16; i += 1) {
      const angle = deterministicSinCos((i / 16) * Math.PI * 2);
      const px = ball.x + angle.cos * radius;
      const py = ball.y + angle.sin * radius;
      if (px < BOARD.x || px >= BOARD.x + WIDTH || py < BOARD.y || py >= BOARD.y + HEIGHT) continue;
      const cell = cellAt(px, py);
      if (cells[cell] === owner) continue;
      flip(cell, owner, timeSec);
      if (pierce) continue;
      if (Math.abs(angle.cos) > Math.abs(angle.sin)) {
        if (angle.cos * ball.vx > 0) reflectX = true;
      } else if (angle.sin * ball.vy > 0) reflectY = true;
    }
    flip(cellAt(ball.x, ball.y), owner, timeSec, true);
    if ((ball.x < BOARD.x + radius && ball.vx < 0) || (ball.x > BOARD.x + WIDTH - radius && ball.vx > 0)) reflectX = true;
    if ((ball.y < BOARD.y + radius && ball.vy < 0) || (ball.y > BOARD.y + HEIGHT - radius && ball.vy > 0)) reflectY = true;
    if (reflectX) ball.vx = -ball.vx;
    if (reflectY) ball.vy = -ball.vy;
    if (reflectX || reflectY) {
      const turn = deterministicSinCos(rng.range(-0.12, 0.12));
      [ball.vx, ball.vy] = [ball.vx * turn.cos - ball.vy * turn.sin, ball.vx * turn.sin + ball.vy * turn.cos];
      // Near-axis paths trap the ball in one column; keep both components alive.
      const least = params.speed * 0.3;
      if (Math.abs(ball.vx) < least) ball.vx = Math.sign(ball.vx || 1) * least;
      if (Math.abs(ball.vy) < least) ball.vy = Math.sign(ball.vy || 1) * least;
      const scale = params.speed / vectorLength(ball.vx, ball.vy);
      ball.vx *= scale;
      ball.vy *= scale;
    }
    for (const pickup of pickups) {
      if (pickup.toSec !== Infinity) continue;
      const center = cellCenter(pickup.cell);
      if (vectorLength(center.x - ball.x, center.y - ball.y) > radius + BOARD.cell * 0.55) continue;
      pickup.toSec = timeSec;
      activate(pickup.power, owner, timeSec, ball);
    }
  };

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    recording.push(balls.flatMap((ball, owner) => [ball.x, ball.y, has(owner, "colossus", timeSec) ? BALL_RADIUS * 2.3 : BALL_RADIUS]));
    shareRecording.push(owned.map((count) => count / cells.length));
    if (winner !== null && timeSec >= decidedSec + TAIL_SEC) break;
    if (winner !== null) continue;

    if (timeSec >= nextDropSec) {
      nextDropSec += params.powerEverySec * rng.range(0.7, 1.3);
      for (const pickup of pickups) if (pickup.toSec === Infinity && timeSec - pickup.fromSec > PICKUP_LIFE_SEC) pickup.toSec = timeSec;
      const waiting = pickups.filter((pickup) => pickup.toSec === Infinity);
      if (waiting.length < 4) {
        const cell = rng.int(0, cells.length - 1);
        pickups.push({ power: POWER_IDS[rng.int(0, POWER_IDS.length - 1)] ?? "nitro", cell, fromSec: timeSec, toSec: Infinity });
        events.push({ timeSec, type: "spawn", ...cellCenter(cell), intensity: 0.7 });
      }
    }
    balls.forEach((ball, owner) => move(owner, ball, timeSec));
    applyPowers(timeSec);

    const shares = owned.map((count) => count / cells.length);
    shares.forEach((share, owner) => (minimumShare[owner] = Math.min(minimumShare[owner] ?? 1, share)));
    const ahead = (shares[0] ?? 0) > (shares[1] ?? 0) ? 0 : 1;
    if (Math.abs((shares[0] ?? 0) - 0.5) > 0.02 && ahead !== leader) {
      if (leader !== -1) leadChanges += 1;
      leader = ahead;
    }
    if (Math.max(...shares) >= params.threshold || timeSec >= params.maxSec) {
      winner = ahead;
      decidedSec = timeSec;
      events.push({ timeSec, type: "eliminate", x: balls[1 - ahead]?.x ?? 0, y: balls[1 - ahead]?.y ?? 0, intensity: 1, target: 1 - ahead });
      events.push({ timeSec, type: "victory", intensity: 1, actor: ahead });
    }
  }

  return {
    durationSec: (recording.length - 1) * STEP_SEC,
    decidedSec,
    limitSec: params.maxSec,
    events,
    winner,
    stats: {
      decidedSec,
      leadChanges,
      winnerLowestShare: minimumShare[winner ?? 0] ?? null,
      finalShare: Math.max(...owned) / cells.length,
      powers: powers.length,
    },
    balls: recording,
    shares: shareRecording,
    history,
    pickups,
    powers,
    shots,
    threshold: params.threshold,
  };
}

/** Pushes the frontier of one row two cells into the rival side. */
function sweepRow(cells: readonly number[], row: number, owner: number, flip: (cell: number) => void): void {
  const frontier: number[] = [];
  for (let column = 0; column < BOARD.columns; column += 1) {
    const cell = row * BOARD.columns + column;
    if (cells[cell] === owner) continue;
    const near = [-2, -1, 1, 2].some((offset) => column + offset >= 0 && column + offset < BOARD.columns && cells[cell + offset] === owner);
    if (near) frontier.push(cell);
  }
  frontier.forEach(flip);
}

function nearestRival(cells: readonly number[], owner: number, ball: Ball, rng: Rng): number | undefined {
  let best: number | undefined;
  let bestDistance = Infinity;
  cells.forEach((holder, cell) => {
    if (holder === owner) return;
    const center = cellCenter(cell);
    const distance = vectorLength(center.x - ball.x, center.y - ball.y) + rng.range(0, 160);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = cell;
    }
  });
  return best;
}
